import { type ValidationRegistry, clone, RuleError } from './validation'
import { type ContentDefinition, type HeroClass, type HeroState, type ItemState, type ActorState, type ComponentState, type Depth, type WorldState, type ContentId, type MapState, type MobState, type CharState, type EquipmentSlot, type GameEngine, type Mutable, type SaveEnvelope, type ReplayData, type DomainEvent, type EngineInput, type CommandResult, type GameCommand, type JsonObject, type ActorId, type Cell, type HazardKind, type MobAiState, type ItemId, type LevelId, type RunStatistics, type SelectionRequest, type ConfirmationSelectionRequest, type ArmorAbilityId, type SubclassId, type QuickslotEntry, type UseItemAction } from './contracts'
import { type BonesLootDescriptor, type BonesBelongings } from './bones'
import { type GeneratedFloor, type WardState, type EarthGuardianState, type AttackOutcome, type GhostQuestComponentState, type GhostQuestRewardOption, type WandmakerRewardSlot, type SummonClass, type EquippedHourglass } from './engine-constants'
import { GameRandom } from './random'
import { type CombatProfile, type AttackOptions } from './combat'
import { type WarriorArmorContext, type SurvivalState, type SurvivalTickResult } from './survival'
import { type MomentumState, momentumFromComponent } from './rogue-subclass'
import { challengeMaskFromSystems, CHAMPION_MOBS_TO_CHAMPION_INITIAL } from './challenges'
import { type CenserGas, type TrinketId, TRINKET_IDS, wondrousResinExtraCurseChance } from './trinkets'
import { type BallisticaResult } from './grid'
import { type ItemDefinition, type MobDefinition } from './content'
import { TERROR_DURATION } from './exotic-scrolls'
import { type PlantSeedKind, type PlantState as RuntimePlantState, type PlantMobState, type PlantChar, type PlantTrapInfo, type PlantCuredBuff, type TimeBubbleState, type PlantDropItem, type PlantWorldContext } from './plants'
import { type CloakStealthReason } from './artifact-cloak'
import { type ClericHero, type ClericBuffState, type ClericSpellCastInput, type ClericSpellCastId, type ClericTarget, type ClericEffect } from './cleric-spells'
import { type RoseGhostCombat, type RosePetalVerdict } from './artifact-spellbook-rose'
import { type AscensionContext, type AscensionSpawnOutcome } from './engine-ascension'
import { type PrisonFightState } from './engine-geometry'
import { type ComboState, type ComboTalents, type ComboHitResult, type CombatAlignment, type ComboMoveId } from './gladiator'
import { type CursedWandHost } from './cursed-wand'
import { type ShopContext } from './engine-shop'
import { type BombContext, type BombFuse } from './engine-bombs'
import { type SandalsState } from './artifact-passives'
import { type ImpQuestSave } from './generation'
import { type FireContext, freezeCellAtImpl } from './engine-fire'
import { type EnchantProcContext } from './enchant-procs'
import { type PrisonBossPhase } from './boss-levels'
import { type WealthEquipmentDrop, type WealthLootContext } from './wealth-loot'
import { type BadgeId as RunBadgeId } from './badge-triggers'
import { type AlchemyRecipe } from './alchemy'
import { type GhostQuestSave, GhostQuest } from './quest-ghost'
import { type WandmakerQuestSave, WandmakerQuest, type WandmakerQuestType } from './quest-wandmaker'
import { type BlacksmithQuestSave, BlacksmithQuest, type BlacksmithUpgradeDefinition } from './quest-blacksmith'
import { type HornAction } from './artifact-horn'
import { scrollFamily } from './item-appearance'
import { pressCellImpl, levelPlantsImpl, writeLevelPlantsImpl, plantAtCellImpl, storeLevelPlantImpl, uprootLevelPlantImpl, charAtCellImpl, plantHeroSpeedImpl, plantMobStateImpl, plantCharImpl, mutablePlantCharImpl, camouflageGlyphLevelImpl, activateCamouflageImpl, transitionCellImpl, plantTrapAtImpl, discoverTrapImpl, disarmTrapImpl, clearWebImpl, enterDoorImpl, affectWellImpl, plantRandomDestinationImpl, beckonPlantMobImpl, plantNaturalismImpl, plantChargeNaturalismImpl, sandalsStateImpl, chaliceRegenInputImpl, detachPlantBuffImpl, prolongNamedBuffImpl, attachPlantBuffImpl, plantBarkskinImpl, plantEarthrootArmorImpl, plantSungrassHealthImpl, plantImbueImpl, plantAdrenalineSurgeImpl, readTimeBubbleImpl, writeTimeBubbleImpl, plantTimeBubbleImpl, processTimeBubbleImpl, disarmTimeBubbleOnHeroImpl, plantReturnOneFloorImpl, freezePlantCellImpl, drawPlantSeedDeckImpl, dropPlantItemImpl, detachPlantSeedImpl, plantContextImpl } from './engine-plants'
import { zapImpl, wandBaseLevelImpl, wandCastLevelImpl, magicChargeActorImpl, magicChargeLevelImpl, applyMagicChargeImpl, consumeMagicChargeImpl, finishWandCastImpl, zapMagicMissileImpl, hasOtherLowerWandImpl, gainWandChargeImpl, zapTransfusionImpl, transfusionFreeChargeImpl, setTransfusionFreeChargeImpl, wardStateImpl, writeWardStateImpl, wardEnergyImpl, maxWardEnergyImpl, zapWardingImpl, spawnWardImpl, wardUpgradeImpl, wardHealImpl, rockArmorActorImpl, rockArmorStateImpl, writeRockArmorImpl, addRockArmorImpl, armorToGuardianImpl, detachRockArmorImpl, earthGuardianStateImpl, writeEarthGuardianStateImpl, setEarthGuardianInfoImpl, spawnEarthGuardianImpl, firstEarthGuardianImpl, guardianAggroImpl, zapLivingEarthImpl, wardEnemyImpl, wardTurnImpl, wardZapImpl, wandDamageRollImpl, charAliveImpl, charFlyingImpl, levelAvoidImpl, zapLightningImpl, lightningArcImpl, zapBlastWaveImpl, resolveBlastPushImpl, occupyPushedCharImpl, trapTypeAtImpl, zapCorrosionImpl, zapRegrowthImpl, readRegrowthChargesImpl, writeRegrowthChargesImpl, plantRegrowthSeedImpl, prolongRootsImpl, applyCorrosionImpl, charPropertiesImpl, freezeHeapAtImpl, bombFuseForImpl, freezeBombFuseImpl, zapFrostImpl, affectWandChillImpl, cursedWandZapImpl, cursedWandExtraEffectImpl, cursedWandHostImpl, wandProcForImpl, wandProcLevelImpl, cursedWandProcImpl, mobCursedWandProcImpl, spawnCursedMirrorImagesImpl, beckonAllImpl, curseHeroEquipmentImpl, zapDisintegrationImpl, zapFireblastImpl, rechargeWandsImpl } from './engine-wands'
import { artifactComponentImpl, equippedArtifactImpl, wornArtifactByPassiveImpl, tickArtifactsImpl, tickCenserImpl, censerTargetImpl, produceCenserGasImpl, seedCenserGasImpl, heroRoseItemImpl, wornRoseImpl, roseUpgradeImpl, collectRosePetalImpl, roseEquippedImpl, spellbookEquippedImpl, roseQuestCompletedImpl, findRoseGhostImpl, roseHeldItemImpl, setRoseHeldItemImpl, roseGhostCombatImpl, roseBossActiveImpl, tickDriedRoseImpl, spawnCursedRoseWraithImpl, tickUnstableSpellbookImpl, useUnstableSpellbookImpl, spellbookDeckImpl, spellbookUpgradeImpl, spellbookOpenAddImpl, spellbookAddScrollImpl, castSpellbookScrollImpl, useDriedRoseImpl, roseSummonImpl, roseDirectImpl, roseOpenOutfitImpl, roseAssignOutfitImpl, returnRoseHeldItemImpl, roseGhostChooseEnemyImpl, roseGhostCanAttackImpl, roseGhostTurnImpl, onRoseGhostDeathImpl, artifactRechargeFromMealImpl, onArtifactUsedImpl, hornEquippedImpl, wornHornImpl, hornUseImpl, hornEatImpl, hornOpenStoreImpl, hornStoreFoodImpl, chargeHornOnExperienceImpl, hornChargeMultiplierImpl, chargeEquippedArtifactImpl, artifactRechargeStateImpl, artifactChargeCapImpl, artifactInitialChargeImpl, equippedHourglassImpl, timeFreezeActiveImpl, hourglassStasisActiveImpl, processHourglassTimeImpl, detachHourglassActiveImpl, disarmHourglassPressesImpl, triggerHourglassPressesImpl, addHourglassPressImpl, tickHourglassStasisImpl, tickHourglassRechargeImpl, tickBeaconRechargeImpl, tickSkeletonKeyRechargeImpl, tickMissingArtifactsImpl, artifactLogImpl, dispelHeroForArtifactImpl, hourglassUseImpl, resolveHourglassChoiceImpl, startHourglassStasisImpl, startHourglassFreezeImpl, collectHourglassSandbagImpl, handleHourglassEquipmentChangeImpl, artifactBossLevelImpl, artifactScalingDepthImpl, artifactInterfloorAllowedImpl, beaconTravelBlockedImpl, beaconUseImpl, beaconSetImpl, beaconReturnImpl, beaconZapImpl, beaconTeleportTargetImpl, beaconRandomRespawnCellImpl, ballisticaWorldImpl, skeletonKeyUseImpl, skeletonKeyAdjacentImpl, skeletonKeyGainExpImpl, skeletonKeyWallImpl, tickKeyWallsImpl, skeletonKeyScatterHeapImpl } from './engine-artifacts'
import { triggerTrapImpl, activateTrapEffectImpl, actorAtImpl, nearestTrapTargetImpl, cellsWithinImpl, flockTrapImpl, summoningTrapImpl, gatewayTrapImpl, disarmingTrapImpl, cursingTrapImpl, warpingTrapImpl, geyserTrapImpl, distortionTrapImpl, removeBuffsImpl, pitfallTrapImpl, heroLandAfterFallImpl } from './engine-traps'
import { mobTurnImpl, bestiarySeenOnSightImpl, throwCrystalActorItemImpl, mobTurnWithSwarmImpl, tickChampionMobImpl, processSwarmIntelImpl, isEyeTypeImpl, isRipperDemonTypeImpl, eyePreTurnImpl, eyeRipperHitImpl, eyeHuntImpl, eyeRipperChaseImpl, ripperDemonHuntImpl, gnollGeomancerSapperImpl, interactGnollGeomancerImpl, gnollGeomancerDashImpl, gnollGeomancerTurnImpl, gnollSapperLosePartnerImpl, gnollSapperHuntImpl, gnollSapperThrowImpl, mobTurnActionImpl, amokTargetImpl, gnollGuardSapperImpl, gnollGuardCanAttackImpl, gnollExileTurnImpl, gnollExileCanAttackImpl, amokTurnImpl, aggressionTargetImpl, attachAggressionImpl, resetAggressionAggroImpl, attachMagicalSleepImpl, affectTerrorImpl, stoneOfClairvoyanceImpl, stoneOfFlockImpl, stoneOfShockImpl, revealMimicImpl, thiefEscapeImpl, dropThiefItemImpl } from './engine-mobs'
import { bossArenaDataImpl, prisonFightStateImpl, setPrisonFightStateImpl, prisonInsideImpl, randomTenguCellPosImpl, storePrisonItemsImpl, clearPrisonEntitiesImpl, applyPrisonBossPhaseImpl, initializeBossFloorStateImpl, bossArenaEntryImpl, startTenguFightImpl, enterTenguArenaImpl, tenguTryAbilityImpl, sealCavesBossArenaImpl, sealCityBossArenaImpl, sealHallsBossArenaImpl, vaultSentryTurnImpl, vaultLaserTurnImpl, demonSpawnerTurnImpl, rollYogFistSummonsImpl, pylonEnergyCellsImpl, setPylonEnergyImpl, clearPylonEnergyImpl, tickPylonEnergyImpl, tickFallingRocksImpl, dm300VentGasImpl, dm300DropRocksImpl, dm300DigImpl, unsealBossArenaImpl, isYogFistImpl, isDwarfKingMinionImpl, findYogFistImpl, hallsEntranceCellImpl, addLockedFloorTimeImpl, dwarfKingPreTurnImpl, dwarfKingPhaseTwoTurnImpl, dwarfKingTypeForImpl, dwarfKingSubjectsImpl, dwarfKingSummoningPosImpl, dwarfKingScheduleSubjectImpl, dwarfKingScheduleSummonImpl, tickBossSummonsImpl, dwarfKingResolveSummonImpl, dwarfKingKingDamagerHitImpl, dwarfKingBreakBarrierImpl, dwarfKingLifeLinkImpl, expireDwarfKingLifelinksImpl, dwarfKingTeleportImpl, yogPreTurnImpl, yogNoticeImpl, yogScheduleDeathRaysImpl, yogFireDeathRaysImpl, yogSummonOnceImpl, yogProcessFistDeathImpl, yogFistPreTurnImpl, yogFistZapImpl, fistHitImpl, yogFistAfterTurnImpl, yogCanSpreadGrassImpl, bossPreTurnImpl, despawnMobImpl } from './engine-bosses'
import { ghostQuestComponentImpl, readGhostQuestStateImpl, writeGhostQuestStateImpl, ghostQuestInstanceImpl, talkToGhostImpl, processGhostQuestKillImpl, claimGhostQuestRewardImpl, removeGhostNpcImpl, wandmakerQuestComponentImpl, readWandmakerQuestStateImpl, writeWandmakerQuestStateImpl, wandmakerQuestInstanceImpl, carriedWandmakerMaterialImpl, detachWandmakerMaterialImpl, talkToWandmakerImpl, claimWandmakerQuestRewardImpl, removeWandmakerNpcImpl, blacksmithQuestComponentImpl, readBlacksmithQuestStateImpl, writeBlacksmithQuestStateImpl, blacksmithNpcImpl, blacksmithQuestInstanceImpl, blacksmithDefinitionImpl, blacksmithUpgradeDefinitionImpl, blacksmithOwnedItemsImpl, carriedDarkGoldCountImpl, carriedPickaxeImpl, addBlacksmithItemToHeroImpl, dropBlacksmithItemImpl, removeBlacksmithItemImpl, emitBlacksmithStaticGapsImpl, talkToBlacksmithImpl, openBlacksmithMenuImpl, openBlacksmithSmithRewardsImpl, completeBlacksmithQuestImpl, resolveBlacksmithSelectionImpl, blacksmithMiningAllowedImpl, mineMiningTerrainImpl, mineBlacksmithVeinImpl, impQuestComponentImpl, readImpQuestStateImpl, writeImpQuestStateImpl, findImpQuestAcrossLevelsImpl, impNpcImpl, carriedDwarfTokensImpl, detachAllDwarfTokensImpl, emitImpStaticGapsImpl, impTokenRequirementImpl, impDialogueTextImpl, talkToImpImpl, claimImpQuestRewardImpl, removeImpNpcImpl, dropImpQuestTokenImpl, talkImpl } from './engine-quests'
import { cloakStealthImpl, ownedCloaksImpl, finishCloakStealthImpl, dispelCloakStealthImpl, handleCloakEquipmentChangeImpl, allyWarpImpl, wallOfLightImpl, hallowedGroundImpl, blessImpl, mnemonicPrayerImpl, holyLanceImpl, auraOfProtectionImpl, layOnHandsImpl, holyIntuitionImpl, cleanseImpl, sunrayImpl, holyTomeImpl, shieldOfLightImpl, searingLightImpl, divineSenseImpl, requireClericImpl, clericHeroImpl, actorByIdImpl, clericBuffOfImpl, clericBuffTurnsImpl, clericBuffStateImpl, clericTomeImpl, clericCastInputImpl, clericTargetImpl, clericCastErrorImpl, guidingLightImpl, holyWeaponImpl, holyWardImpl, smiteImpl, lifeLinkImpl, beamingRayImpl, stasisImpl, radianceImpl, poweredLifeLinkAllyImpl, lifeLinkSpellAllyImpl, castClericSpellCommonImpl, applyClericEffectsImpl, clericBuffCodecImpl, attachClericBuffImpl, ascendedFormImpl, judgementImpl, divineInterventionImpl, flashImpl, challengeImpl, spiritHawkImpl, deathMarkImpl, warpBeaconImpl } from './engine-cleric'
import { affectLightImpl, prolongLightImpl } from './light-buff'
import { warpBeaconReturnImpl, warpBeaconClearImpl, endureImpl, powerOfManyImpl, feintImpl, spectralBladesImpl, smokeBombImpl, elementalBlastImpl, shockwaveImpl, storeFormImpl, applyStoredFormImpl, trinityImpl, elementalStrikeImpl, naturesPowerImpl, shadowCloneImpl, wildMagicImpl, heroicLeapImpl, ratmogrifyImpl } from './engine-abilities'
import { isMimicTargetImpl, comboActorImpl, comboStateImpl, comboPointsImpl, removeBuffActorImpl, writeComboImpl, emitComboHitImpl, recordComboHitImpl, parryTrackerActorImpl, attachParryTrackerImpl, isCharmedByImpl, heroCanAttackImpl, comboDecayFactorImpl, addComboTimeImpl, heroDrRollImpl, heroDamageRollImpl, consumePhysicalEmpowerHitImpl, attachPhysicalEmpowerImpl, drRollForImpl, comboMoveCommandImpl, performComboAttackImpl, executeComboAttackImpl, clobberOnHitImpl, crushAoeImpl, furyFollowupsImpl, applyComboLethalDefenseImpl } from './engine-combo'
import { chargeWandsImpl, weaponStatsImpl, fireContextImpl, addHazardImpl, tickHazardsImpl, igniteFireImpl, destroyTerrainImpl, chillAreaImpl, igniteAreaImpl, igniteBombImpl, clearHazardsAroundImpl, dm200GasImpl, blinkAdjacentImpl, teleportMobImpl, golemTeleportImpl, necromancerSummonImpl, guardChainImpl, crystalWispZapImpl, shamanZapImpl, magicBoltHitsImpl, retreatStepImpl, dm100ZapImpl, potionSplashImpl, freezingAffectImpl, clearFireCellImpl, triggerSacrificialFireImpl } from './engine-hazards'
import { teleportCharImpl, randomRespawnCellImpl, moveImpl, vertigoTravelImpl, crystalGuardianParentSpeedImpl, crystalGuardianNextStepImpl, mobTravelImpl, heroTravelImpl, autoTransitionImpl, heroLevitatesWithinDelayImpl, openChasmJumpImpl, resolveChasmJumpImpl, uniqueMiningOwnerImpl, activateMiningTransitionImpl, resolveMiningTransitionImpl, descendImpl, ascendImpl, changeFloorImpl } from './engine-travel'
import { stackIntoInventoryImpl, collectHeapItemImpl, autoPickupImpl, setTerrainImpl, ensureLockedFloorImpl, ownedImpl, bagDefinitionImpl, bagAcceptsItemImpl, containerItemsImpl, containerCanHoldImpl, bagCanHoldImpl, backpackCapacityImpl, containerForImpl, grabBagItemsImpl, refillBagImpl, liquidNatureImpl, shuffleImpl, consumeImpl, giveCreatedItemToHeroImpl, wellAtImpl, applyWellImpl, openChestImpl, spawnHauntedWraithImpl, depthKeyImpl, consumeDewImpl, pickupImpl, openFirstAmuletConfirmationImpl, spawnItemImpl, giveItemImpl } from './engine-inventory'
import { quickslotsImpl, quickSlotCommandImpl, useQuickslotCommandImpl, pruneQuickslotsImpl } from './engine-quickslot'
import { emptyQuickslots } from './quickslot'
import { snipersMarkImpl, type SnipersMarkShot, throwPlantSeedImpl, ceremonialCandleComponentImpl, setCeremonialCandleAflameImpl, checkCeremonialCandlesImpl, throwCeremonialCandleImpl, throwBlandfruitImpl, throwItemImpl, applyThrownMissileHitImpl, throwForceCubeImpl, crossbowForDartsImpl, dartCrossbowLevelImpl, sharpshootingLevelBonusImpl, dartLevelImpl, clearCrossbowChargeImpl, syncCrossbowChargeImpl, applyCrossbowEnchantProcImpl, dartProcImpl, processChargedShotImpl, displacingDartTeleportImpl, cleanseDartPositiveBuffsImpl, cureActorImpl, dartBlessTargetImpl, placeHeapItemImpl, finishDartThrowImpl, dartTipStartImpl, dartTipOptionsImpl, applyDartTipImpl, dartCleanStartImpl, applyDartCleanImpl, detachStackUnitsImpl } from './engine-throw'
import type { DartProcResult } from './engine-throw'
import type { WeaponEnchantProcOutcome } from './weapon-proc'
import { dieImpl, rollToDropLootImpl, applyLuckProcEngineImpl, dropGnollExileLootEngineImpl, dropLuckProcLootEngineImpl, genConsumableDropImpl, wealthLootContextImpl, wealthBonusImpl, wealthEquipBonusImpl, wealthTrackerImpl, tryForBonusDropImpl, genEquipmentDropImpl, randomSupportedWeaponEnchantmentEngineImpl, enchantPowerMultiplierImpl, projectingReachBonusImpl, dropSimpleMobLootEngineImpl, dropGuaranteedArmorLootEngineImpl, dropGuaranteedGooBlobLootEngineImpl, mobLootDropBonusEngineImpl, dropHallsMobLootImpl, bonesBelongingsImpl, pendingBonesImpl, recordHeroDeathCauseImpl, recordBonesLeaveImpl, heroCarriesRemainsImpl, validateRunBadgesImpl, unlockRunBadgesImpl } from './engine-loot'
import { gainItemIdentificationOnExpImpl } from './item-identification'
import { floorExploreFactsImpl, levelExplorePercentImpl, recordLevelExploredImpl } from './engine-explore'
import { beginAnkhResurrectImpl, restoreLostInventoryImpl } from './engine-ankh'
import { addLandmarkToSystems, removeLandmarkFromSystems, type Landmark } from './notes'
import { scheduleSinkHoleImpl, tickDelayedPitImpl } from './engine-traps'
import { scheduleSuperNovaImpl, tickSuperNovaImpl } from './super-nova'
import { scheduleGravityChaosImpl, tickGravityChaosImpl } from './gravity-chaos'
import { trinketLevelImpl, hasBuffImpl, addCharmImpl, type CharmOptions, recoverCharmImpl, isCleansedImpl, cleanseActorImpl, detachNegativeBuffsImpl, prolongBuffImpl, addBuffImpl, markBleedSourceImpl, setBleedingImpl, attachTimedBuffImpl, upsertTimedBuffImpl, applyBarrierImpl, incBarrierShieldImpl, applyBarrierActorImpl, useRemainsItemImpl, bowFragmentGrassImpl, applyBarkskinImpl, magicalSightActiveImpl, divineInspirationTiersImpl, boostDivineTierImpl, removeBuffTypeImpl, ascensionContextImpl, heroCarriesAmuletImpl, resetAscensionMobImpl, spawnAscensionMobImpl, ascensionOnMobAddedImpl, setHealingImpl, miningRespawnerTurnImpl, buffTurnImpl, survivalImpl, wellFedActorImpl, hasWellFedImpl, attachWellFedImpl, commitSurvivalImpl, survivalTurnImpl, attachChallengeArenaImpl, attachDreadImpl, attachTerrorImpl, attachDoomImpl, attachMagicImmunityImpl, spawnSacrificialMobImpl } from './engine-buffs'
import { eatImpl, blandfruitPotionTypeImpl, frozenCarpaccioEffectImpl, phantomMeatEffectImpl, supplyRationEffectImpl, applyFoodSatisfyEffectImpl, applyBlandfruitPotionImpl, applyOnFoodEatenImpl, potionOfHealingEffectImpl, satisfyHungerImpl, heroEarnExperienceImpl, heroLevelUpImpl, htBoostAmountImpl, htBoostBuffImpl, levelUpHTBoostImpl, applyHTBoostImpl, recomputeHeroHTImpl, applyArcaneArmorImpl, rollUnstablePotionImpl, applyUnstablePotionToHeroImpl, drinkBrewImpl, drinkElixirImpl, throwBrewImpl, throwElixirImpl, drinkImpl, masteryCandidatesImpl, applyMasteryImpl, dragonsBreathImpl, startScrollReadImpl, finishScrollReadImpl } from './engine-consumables'
import { foresightScanImpl, grantAllyLootImpl, metamorphTalentTierImpl, metamorphReplaceCandidatesImpl, resolveMetamorphSelectionImpl, spawnPrismaticImageImpl, closestVisibleEnemyImpl, reGuardPrismaticImageImpl, prismaticImageTurnImpl, charmedByHeroImpl, alliedMobTurnImpl, candidatesImpl, isTransmutableImpl, transmuteTargetImpl, selectionImpl } from './engine-selection'
import { absorbRockArmorImpl, activatePylonsImpl, attachRiposteTrackerImpl, barkskinLevelImpl, beginTenguPauseImpl, collapseCrystalGuardianImpl, crossbowChargedMeleeProcImpl, damageBaseImpl, detachFrostImpl, dwarfKingPostDamageImpl, finishTenguFightImpl, gainArtifactExpImpl, gnollGeomancerInvulnerableImpl, lifeLinkSplitImpl, mimicStealImpl, recoverFearImpl, resolveParryDefenseImpl, shockArcImpl, tenguArenaJumpImpl, tenguPhaseOneJumpImpl, thiefStealImpl, wandStaffOnHitImpl, yogCellForImpl, yogFistNearYogImpl, yogFistPostDamageImpl, yogPostDamageImpl, cleanTenguCellImpl, dropStoredPrisonItemsImpl, livingEarthStaffOnHitImpl, magicMissileStaffOnHitImpl, placeTenguDartTrapsImpl, seedPylonEnergyImpl, transfusionStaffOnHitImpl, wardingStaffOnHitImpl, yogAddFistImpl, crystalProcEngineImpl, corruptDefenderEngineImpl, bloomingProcEngineImpl, vampiricProcEngineImpl, applyKineticAfterDamageEngineImpl, kineticStoredBonusEngineImpl, isMagicDamageSourceImpl } from './engine-damage'
import { fireVolumeAtImpl, identifyTypeImpl, useSpellImpl, spellProjectileImpl, carriedItemsImpl, openSpellSelectionImpl, heroComponentOfImpl, setHeroComponentImpl, clearHeroComponentImpl, alchemizeCandidatesImpl, alchemizeOptionsImpl, shopCanSellImpl, itemSaleValueImpl, itemEnergyValueImpl, curseInfusionUsableImpl, curseInfusionCandidatesImpl, magicalInfusionUsableImpl, magicalInfusionCandidatesImpl, recycleUsableImpl, recycleCandidatesImpl, recycleReplacementImpl, spellItemSelectedImpl, applyCurseInfusionImpl, applyMagicalInfusionImpl, applyRecycleImpl, applyAlchemizeImpl, summonImbueCandidatesImpl, imbueSummonElementalImpl, summonClassOfImpl, castSummonElementalImpl, castBeaconOfReturningImpl, setReturnBeaconImpl, returnWithBeaconImpl, castUnstableSpellImpl, castWildEnergyImpl, castPhaseShiftImpl, castReclaimTrapImpl, castTelekineticGrabImpl, pickupDelayOfImpl, randomDestinationImpl, spellTeleportToLocationImpl, extendArtifactRechargeImpl, curseInfusionBonusOfImpl, setCurseInfusionBonusImpl, wandMaxChargesImpl, metamorphChooseCandidatesImpl } from './engine-spell-items'
import { monkEmpoweredOf } from './monk-energy'
import { ringStrengthBonusImpl, reconcileRingStrengthImpl, equipImpl, transferArmorSealImpl, imbueWandImpl, monkAbilityImpl, freerunImpl, berserkImpl, sealTransferImpl, sealDetachImpl, sealAffixImpl, classArmorTransferImpl, applyClassArmorTransferImpl, spiritRingLevelImpl, artifactChargeMultiplierImpl, armorChargeMultiplierImpl, artifactIsRechargingImpl, gainWeaponChargeImpl, weaponAbilityImpl, equipSecondaryImpl, swapWeaponsImpl, applyTwinUpgradesImpl, dropItemImpl, unequipImpl, equippedArmorImpl, equippedClassArmorImpl, ownedKingsCrownImpl, upgradeCrownArmorImpl, subclassOptionsImpl, chalicePrickWarnImpl, applyChalicePrickImpl, sandalsFeedImpl, sandalsAbsorbSeedImpl, sandalsRootImpl, artifactProcImpl, chainsCastImpl, chainEnemyImpl, chainLocationImpl, toolkitUseImpl, useItemImpl, addRechargingTurnsImpl, maybeRefundRunestoneImpl, augmentStoneOptionsImpl, intuitionTypeKnownImpl, intuitionGuessOptionsImpl, detectMagicOnItemImpl } from './engine-equipment'
import { openEnergizeSelectorImpl, openEnergizeSelectionImpl, resolveEnergizeSelectionImpl } from './alchemy-energize'
import { alchemyEnergyStateImpl, addAlchemyEnergyImpl, catalystComponentImpl, drawTrinketIdImpl, catalystUseImpl, upgradeTrinketImpl, brewImpl, brewSeedsImpl, variableBrewCandidatesImpl, openVariableBrewSelectionImpl, resolveVariableBrewSelectionImpl, openMaterialApplySelectionImpl, wandResinBonusOfImpl, setWandResinBonusImpl, applyArcaneResinImpl, applyLiquidMetalImpl, consumeMaterialImpl } from './engine-alchemy'
import { challengeMaskImpl, hasChallengeImpl, championMobsToChampionImpl, setChampionMobsToChampionImpl, applyChampionRollImpl, checkpointImpl, resetInitialImpl, snapshotImpl, exportReplayImpl, saveImpl, nextItemIdImpl, recordImpl, acknowledgeImpl, dispatchImpl, mapImpl, occupiedImpl, validCellImpl, distanceImpl, emitImpl, mapFeelingImpl, spendImpl, spendConstantImpl, restHeroImpl, commandImpl, chooseTalentImpl, momentumActorImpl, attachMomentumImpl, readMomentumImpl, writeMomentumImpl, gainMomentumStackImpl, momentumTurnImpl, enchantProcContextImpl, readScrollEngineImpl, tickCrystalRepairEngineImpl, shatterPotionEngineImpl, earthGuardianTurnEngineImpl, tickConservedDamageEngineImpl, attackEngineImpl, damageEngineImpl, revealSecretDoorImpl, searchImpl, bombContextImpl, throwBombImpl, snuffBombFuseImpl, nextBombFuseImpl, detonateDueBombsImpl, healTargetImpl, cureTargetImpl, plantSeedImpl, beckonMobsImpl, spawnSheepImpl, statsImpl, addQuestScoreImpl, addBossScoreImpl, buyImpl, shopContextImpl, sellImpl, buybackImpl, stealImpl, restockImpl, shopkeeperHarmImpl, developerImpl } from './engine-core'
import { refreshVisionImpl, smokeBlockedFovImpl, scryImpl, trapEntriesImpl, addCharAwarenessImpl, affectCharAwarenessImpl, addHeapAwarenessImpl, tickAwarenessImpl } from './engine-vision'
import { tickBoomerangReturnImpl, advanceImpl, interactCrystalSpireImpl, crystalSpireTurnImpl } from './engine-turn'
export { createGame, createTestScenarioGame, restoreGame, replayGame, gameEngineModule } from './engine-factory'
export type { TestScenarioOptions } from './engine-factory'
export type { GeneratedFloor } from './engine-constants'

/** `Plant.Seed` type id -> seed kind, for the engine's throw routing. */

/* ---------------------------------------------------------------------- */
/* WandOfMagicMissile / WandOfWarding / WandOfLivingEarth / Transfusion   */
/* ---------------------------------------------------------------------- */

/* ------------------- Runestone batch (items/stones/*) -------------------- */

/* ------------------------- Alchemy materials ------------------------- */

/* ---------------------------- Spell items ---------------------------- */

/* ------------------- Missing artifact batch (three classes) ------------- */

/* ---------------------------- Wandmaker quest ---------------------------- */

/* ---------------------------- Blacksmith quest --------------------------- */

/* ------------------------------- Imp quest ------------------------------- */

/* ---------------------------- Sad Ghost quest ---------------------------- */

/** Explicit integration boundary; never uses fixture content or approximate fallback maps. */
export interface EngineDependencies extends ValidationRegistry {
  definitions: ReadonlyMap<string, ContentDefinition>
  createHero(levelId: string, cell: number, nextActorId: number, nextItemSequence: number, heroClass: HeroClass): { hero: HeroState; items: readonly ItemState[]; actors: readonly ActorState[]; systems: readonly ComponentState[]; nextActorId: number; nextItemSequence: number }
  /**
   * `challengesMask` is `Dungeon.challenges` for this floor. The floor-1 call
   * has no world yet, so `createGame` passes the new-run mask explicitly; later
   * floors pass the mask persisted in `world.systems`.
   */
  generateMiningLevel?(depth: Depth, seed: string, quest: 1 | 2, nextActorId: number, nextItemSequence: number, bones?: readonly BonesLootDescriptor[] | null): GeneratedFloor
  generateVaultLevel?(depth: Depth, seed: string, nextActorId: number, nextItemSequence: number, heroClass: HeroClass, challengesMask: number, rewardOptions?: readonly { readonly typeId: ContentId; readonly level: number; readonly cursed: boolean; readonly identified: boolean; readonly levelKnown?: boolean; readonly charges?: number; readonly enchantment?: string; readonly glyph?: string }[]): GeneratedFloor
  generateLevel(depth: Depth, seed: string, random: GameRandom, nextActorId: number, nextItemSequence: number, world?: WorldState, challengesMask?: number, bones?: readonly BonesLootDescriptor[] | null, journal?: import('./journal-state').JournalState): GeneratedFloor
  createMob(typeId: ContentId, id: number, map: MapState, cell: number, random?: GameRandom): MobState
  createItem(typeId: ContentId, id: string, location: ItemState['location'], quantity: number, options?: { readonly depth?: number; readonly level?: number; readonly cursed?: boolean; readonly identified?: boolean; readonly levelKnown?: boolean; readonly cursedKnown?: boolean }): ItemState
  combatProfile(actor: CharState, world: WorldState): CombatProfile
  equipmentSlot(item: ItemState): EquipmentSlot | null
  actionDelay(actor: CharState, action: 'move' | 'attack' | 'equip', world: WorldState): number
  /** `Dungeon.findStep`: `flying` moves treat AVOID cells (chasm) as passable. */
  nextStep(map: MapState, from: number, to: number, occupied: readonly number[], flying?: boolean): number | null
  fieldOfView(map: MapState, cell: number, radius?: number): readonly boolean[]
  lineOfSight(map: MapState, from: number, to: number): boolean
  /** Terrain cache verification is owned by the grid/content implementation. */
  validateMap(map: MapState): boolean
  /** Must explicitly certify the full required initial dependency chain; otherwise createGame blocks. */
  creationBlockers: readonly string[]
  experimental?: readonly string[]
  /** Content-specific upgrade rules include curses and enchantment rolls. */
  upgradeItem?(item: ItemState, random: GameRandom): ItemState
  isUpgradable?(item: ItemState): boolean
  warriorArmor?(world: WorldState): WarriorArmorContext | null
}

export let dependencies: EngineDependencies | null = null
/** Installed once by the shared composition module; Vue/CLI must use the same provider. */
export function installEngineDependencies(value: EngineDependencies): void { dependencies = value }
/** Read-only projection of the attached Momentum buff; used by content modifiers. */
export function momentumStateFromWorld(world: Pick<WorldState, 'actors' | 'hero'>): MomentumState | null {
  const actor = world.actors.find(entry => entry.active && entry.typeId === 'buff:momentum' && entry.components[0]?.data.targetId === world.hero.id)
  if (!actor) return null
  try { return momentumFromComponent(actor.components[0]!.data) } catch { return null }
}
/**
 * `Dungeon.challenges` read from the persisted `engine:challenges` systems
 * codec (0 for saves that predate it). Every challenge rule takes this explicit
 * mask; the engine never keeps a second copy of the run's challenge state.
 */
export function challengesMaskFromWorld(world: Pick<WorldState, 'systems'>): number {
  return challengeMaskFromSystems(world.systems) ?? 0
}
/** Persisted `Dungeon.mobsToChampion` systems codec. */
export const CHAMPION_STATE_COMPONENT = 'engine:champions' as const satisfies ContentId
/** Per-mob `Mob.timeSeenAt` for SWARM_INTELLIGENCE (stored on MobState.components). */
export const SWARM_SEEN_COMPONENT = 'engine:swarm-seen' as const satisfies ContentId
export function championStateComponent(mobsToChampion: number): ComponentState {
  return { typeId: CHAMPION_STATE_COMPONENT, version: 1, data: { mobsToChampion } }
}
/**
 * `Dungeon.mobsToChampion` for a run. `Dungeon.init` starts at 1; a save
 * without the codec (or a first floor with no world yet) keeps that value.
 */
export function championMobsFromWorld(world: Pick<WorldState, 'systems'> | undefined): number {
  const component = world?.systems.find(entry => entry.typeId === CHAMPION_STATE_COMPONENT)
  const value = component?.data.mobsToChampion
  return typeof value === 'number' && Number.isFinite(value) ? value : CHAMPION_MOBS_TO_CHAMPION_INITIAL
}

/* --------------------------- Boss arena data --------------------------- */

export class Engine implements GameEngine {
  saveData: Mutable<SaveEnvelope>
  initial: SaveEnvelope
  entries: Mutable<ReplayData['entries']> = []
  events: Mutable<DomainEvent>[] = []
  commandId = ''
  wandZapContext = false
  /** WildMagic chains several wands inside one hero turn; their casts must not each spend. */
  suppressWandSpend = false
  /** Prevents WondrousResin's extra cursed effect from recursively rolling itself. */
  wondrousExtraActive = false
  /** `Scroll.anonymous` + `talentChance = 0` for the spellbook's transient scroll. */
  anonymousScrollCast = false
  /**
   * UnstableSpell's transient scroll when the rolled scroll opens a target
   * window (Identify, Transmutation). Save is impossible while a selection is
   * pending, so the id never needs to be persisted.
   */
  unstableCastScrollId: string | null = null
  random: GameRandom
  /** Momentum.movedLastTurn: runtime-only; `restoreFromBundle` resets it to false. */
  momentumMovedLastTurn = new Map<number, boolean>()
  /** `HighGrass.freezeTrample`: prevents grass loot from trampling its own cell. Runtime-only. */
  trampleFrozen = false
  /** `Hero.canSelfTrample` runtime flag; `Hero.ready()` sets it, a real step clears it. */
  heroSelfTrampleReady = false
  /** `Hero.resting`: transient (not stored by `Hero.store`), cleared on damage, action or a newly visible enemy. */
  heroResting = false
  /** Attempted resting constants this run; bounds the synchronous headless rest loop. */
  heroRestTurns = 0
  /** Enemies visible when the current rest started, for `Hero.checkVisibleMobs`. */
  heroRestVisibleIds = new Set<number>()
  constructor(save: SaveEnvelope, readonly dep: EngineDependencies) {
    this.saveData = clone(save) as Mutable<SaveEnvelope>
    this.initial = clone(save)
    // Saves before the quickslot slice omit the field; `QuickSlot.reset()` on
    // load means six empty slots.
    if (this.w.quickslots === undefined) (this.w as Mutable<WorldState>).quickslots = emptyQuickslots()
    // Older saves folded the Ring of Might bonus into `strength` without a
    // separate marker. Seed the marker from the equipped ring, then reconcile so
    // an already-active MagicImmune immediately suppresses it.
    if (this.w.hero.ringStrengthBonus === undefined) {
      const ringId = this.w.hero.equipment.ring
      const ring = ringId ? this.w.items.find(entry => entry.id === ringId) : undefined
      ;(this.w.hero as Mutable<HeroState>).ringStrengthBonus = ring ? ringStrengthBonusImpl.call(this, ring) : 0
    }
    this.reconcileRingStrength()
    this.recomputeHeroHT()
    this.random = GameRandom.fromState(save.payload.world.random, { seedSource: () => save.payload.world.seed })
  }
  get w() { return this.saveData.payload.world }
  challengeMask(): number { return challengeMaskImpl.call(this) }
  hasChallenge(bit: number): boolean { return hasChallengeImpl.call(this, bit) }
  championMobsToChampion(): number { return championMobsToChampionImpl.call(this) }
  setChampionMobsToChampion(value: number): void { return setChampionMobsToChampionImpl.call(this, value) }
  applyChampionRoll(mob: Mutable<MobState>, rolledType: string, scalingDepth: number): boolean { return applyChampionRollImpl.call(this, mob, rolledType, scalingDepth) }
  checkpoint(): SaveEnvelope { return checkpointImpl.call(this) }
  resetInitial(): void { return resetInitialImpl.call(this) }
  snapshot(): WorldState { return snapshotImpl.call(this) }
  exportReplay(): ReplayData { return exportReplayImpl.call(this) }
  save() { return saveImpl.call(this) }
  nextItemId(): string { return nextItemIdImpl.call(this) }

  record(input: EngineInput, result: CommandResult) { return recordImpl.call(this, input, result) }
  acknowledge(token: string): CommandResult { return acknowledgeImpl.call(this, token) }
  dispatch(command: GameCommand): CommandResult { return dispatchImpl.call(this, command) }
  map() { return mapImpl.call(this) }
  occupied(except?: number): number[] { return occupiedImpl.call(this, except) }
  validCell(cell: unknown): cell is number { return validCellImpl.call(this, cell) }
  distance(a: number, b: number): number { return distanceImpl.call(this, a, b) }
  emit(type: DomainEvent['type'], actor: CharState | null, target: CharState | null, data: JsonObject = {}, from: number | null = null, to: number | null = null) { return emitImpl.call(this, type, actor, target, data, from, to) }
  mapFeeling(): string | null { return mapFeelingImpl.call(this) }

  refreshVision(): void { return refreshVisionImpl.call(this) }
  smokeBlockedFov(cell: number, radius = 8): readonly boolean[] { return smokeBlockedFovImpl.call(this, cell, radius) }
  spend(actor: Mutable<ActorState>, cost: number): void { return spendImpl.call(this, actor, cost) }
  spendConstant(actor: Mutable<ActorState>, time: number): void { return spendConstantImpl.call(this, actor, time) }
  restHero(fullRest: boolean): void { return restHeroImpl.call(this, fullRest) }
  command(c: GameCommand): void { commandImpl.call(this, c); this.recomputeHeroHT() }
  chooseTalent(talentId: string): void { return chooseTalentImpl.call(this, talentId) }

  artifactComponent(item: ItemState): Mutable<ComponentState> | undefined { return artifactComponentImpl.call(this, item) }

  equippedArtifact(passive: 'thorns' | 'foresight' | 'chalice' | 'rose' | 'horn' | 'chains' | 'toolkit' | 'spellbook' | 'sandals' | 'hourglass' | 'beacon' | 'key' | 'armband'): { item: Mutable<ItemState>; data: Mutable<ComponentState>; stats: NonNullable<ItemDefinition['artifact']> } | null { return equippedArtifactImpl.call(this, passive) }

  wornArtifactByPassive(passive: 'thorns' | 'foresight' | 'chalice' | 'rose' | 'horn' | 'chains' | 'toolkit' | 'spellbook' | 'sandals' | 'hourglass' | 'beacon' | 'key' | 'armband'): { item: Mutable<ItemState>; data: Mutable<ComponentState>; stats: NonNullable<ItemDefinition['artifact']> } | null { return wornArtifactByPassiveImpl.call(this, passive) }

  scry(id: string, cell: number): void { return scryImpl.call(this, id, cell) }

  trapEntries(): readonly JsonObject[] { return trapEntriesImpl.call(this) }

  addCharAwareness(charId: ActorId, turns: number): void { return addCharAwarenessImpl.call(this, charId, turns) }

  affectCharAwareness(charId: ActorId, turns: number): void { return affectCharAwarenessImpl.call(this, charId, turns) }

  addHeapAwareness(pos: Cell, depth: Depth, branch: number, turns: number): void { return addHeapAwarenessImpl.call(this, pos, depth, branch, turns) }

  tickAwareness(): void { return tickAwarenessImpl.call(this) }

  tickArtifacts(): void { return tickArtifactsImpl.call(this) }

  tickCenser(): void { return tickCenserImpl.call(this) }

  censerTarget(): Mutable<MobState> | null { return censerTargetImpl.call(this) }

  produceCenserGas(level: number, target: Mutable<MobState>): { cell: number; gas: CenserGas; quantity: number } | null { return produceCenserGasImpl.call(this, level, target) }

  seedCenserGas(gas: CenserGas, cell: number, quantity: number): void { return seedCenserGasImpl.call(this, gas, cell, quantity) }

  /* -------------------- UnstableSpellbook / DriedRose -------------------- */

  heroRoseItem(): Mutable<ItemState> | undefined { return heroRoseItemImpl.call(this) }

  wornRose(): { item: Mutable<ItemState>; data: Mutable<ComponentState> } | null { return wornRoseImpl.call(this) }

  roseEquipped(item: ItemState): boolean { return roseEquippedImpl.call(this, item) }

  spellbookEquipped(item: ItemState): boolean { return spellbookEquippedImpl.call(this, item) }

  roseQuestCompleted(): boolean { return roseQuestCompletedImpl.call(this) }

  findRoseGhost(data: ComponentState): Mutable<MobState> | null { return findRoseGhostImpl.call(this, data) }

  roseHeldItem(data: ComponentState, slot: 'weapon' | 'armor'): ItemState | null { return roseHeldItemImpl.call(this, data, slot) }

  setRoseHeldItem(data: Mutable<ComponentState>, slot: 'weapon' | 'armor', item: ItemState | null): void { return setRoseHeldItemImpl.call(this, data, slot, item) }

  roseUpgrade(item: Mutable<ItemState>, data: Mutable<ComponentState>): void { return roseUpgradeImpl.call(this, item, data) }

  collectRosePetal(petal: ItemState): RosePetalVerdict { return collectRosePetalImpl.call(this, petal) }

  roseGhostCombat(): RoseGhostCombat { return roseGhostCombatImpl.call(this) }

  roseBossActive(): boolean { return roseBossActiveImpl.call(this) }

  tickDriedRose(): void { return tickDriedRoseImpl.call(this) }

  spawnCursedRoseWraith(): void { return spawnCursedRoseWraithImpl.call(this) }

  tickUnstableSpellbook(): void { return tickUnstableSpellbookImpl.call(this) }

  useUnstableSpellbook(item: Mutable<ItemState>, action: 'read' | 'add' | undefined): void { return useUnstableSpellbookImpl.call(this, item, action) }

  spellbookDeck(data: Mutable<ComponentState>, level: number): ContentId[] { return spellbookDeckImpl.call(this, data, level) }

  spellbookUpgrade(item: Mutable<ItemState>, data: Mutable<ComponentState>): void { return spellbookUpgradeImpl.call(this, item, data) }

  spellbookOpenAdd(item: Mutable<ItemState>): void { return spellbookOpenAddImpl.call(this, item) }

  spellbookAddScroll(item: Mutable<ItemState>, selected: Mutable<ItemState>): boolean { return spellbookAddScrollImpl.call(this, item, selected) }

  castSpellbookScroll(spellbook: Mutable<ItemState>, scrollTypeId: ContentId): void { return castSpellbookScrollImpl.call(this, spellbook, scrollTypeId) }

  useDriedRose(item: Mutable<ItemState>, action: 'summon' | 'direct' | 'outfit' | undefined, cell?: number): void { return useDriedRoseImpl.call(this, item, action, cell) }

  roseSummon(item: Mutable<ItemState>, data: Mutable<ComponentState>): void { return roseSummonImpl.call(this, item, data) }

  roseDirect(item: Mutable<ItemState>, data: Mutable<ComponentState>, cell?: number): void { return roseDirectImpl.call(this, item, data, cell) }

  roseOpenOutfit(item: Mutable<ItemState>): void { return roseOpenOutfitImpl.call(this, item) }

  roseAssignOutfit(rose: Mutable<ItemState>, data: Mutable<ComponentState>, selected: Mutable<ItemState>): void { return roseAssignOutfitImpl.call(this, rose, data, selected) }

  returnRoseHeldItem(held: ItemState): void { return returnRoseHeldItemImpl.call(this, held) }

  /* --------------------------- GhostHero behavior --------------------------- */

  roseGhostChooseEnemy(ghost: Mutable<MobState>): Mutable<MobState> | null { return roseGhostChooseEnemyImpl.call(this, ghost) }

  roseGhostCanAttack(ghost: MobState, enemy: CharState): boolean { return roseGhostCanAttackImpl.call(this, ghost, enemy) }

  roseGhostTurn(ghost: Mutable<MobState>): void { return roseGhostTurnImpl.call(this, ghost) }

  onRoseGhostDeath(ghost: Mutable<MobState>): void { return onRoseGhostDeathImpl.call(this, ghost) }

  zap(id: string, cell: number, options: { readonly ignoreMagicImmune?: boolean } = {}): void {
    zapImpl.call(this, id, cell, options)
    // `WondrousResin`: after a normal wand onZap, extra positive curse effect.
    if (cell === this.w.hero.pos) return
    const item = this.w.items.find(entry => entry.id === id)
    if (!item || item.cursed) return
    const chance = wondrousResinExtraCurseChance(this.trinketLevel(TRINKET_IDS.wondrousResin))
    if (this.wondrousExtraActive || chance <= 0 || this.random.Float() >= chance) return
    this.wondrousExtraActive = true
    try { this.cursedWandExtraEffect(item as Mutable<ItemState>, cell) } finally { this.wondrousExtraActive = false }
  }

  /* ---------------------------------------------------------------------- */
  /* WandOfMagicMissile / WandOfTransfusion / WandOfWarding / LivingEarth    */
  /* ---------------------------------------------------------------------- */

  wandBaseLevel(item: ItemState): number { return wandBaseLevelImpl.call(this, item) }

  wandCastLevel(item: ItemState, charges: number): number { return wandCastLevelImpl.call(this, item, charges) }

  magicChargeActor(): Mutable<ActorState> | undefined { return magicChargeActorImpl.call(this) }

  magicChargeLevel(): number { return magicChargeLevelImpl.call(this) }

  applyMagicCharge(level: number): boolean { return applyMagicChargeImpl.call(this, level) }

  consumeMagicCharge(item: ItemState, remainingCharges: number, justApplied: boolean): void { return consumeMagicChargeImpl.call(this, item, remainingCharges, justApplied) }

  finishWandCast(item: Mutable<ItemState>, charges: number, justAppliedMagicCharge: boolean): void { return finishWandCastImpl.call(this, item, charges, justAppliedMagicCharge) }

  zapMagicMissile(item: Mutable<ItemState>, bolt: BallisticaResult, charges: number): void { return zapMagicMissileImpl.call(this, item, bolt, charges) }

  hasOtherLowerWand(item: ItemState, level: number): boolean { return hasOtherLowerWandImpl.call(this, item, level) }

  /** `WandOfMagicMissile.onHit`: `gainCharge(0.5f * procMultiplier)` on every other wand. */

  gainWandCharge(item: Mutable<ItemState>, charge: number): void { return gainWandChargeImpl.call(this, item, charge) }

  zapTransfusion(item: Mutable<ItemState>, bolt: BallisticaResult, charges: number): void { return zapTransfusionImpl.call(this, item, bolt, charges) }

  transfusionFreeCharge(item: ItemState): boolean { return transfusionFreeChargeImpl.call(this, item) }

  setTransfusionFreeCharge(item: Mutable<ItemState>, free: boolean): void { return setTransfusionFreeChargeImpl.call(this, item, free) }

  /* ------------------------- WandOfWarding ------------------------------ */

  wardState(ward: MobState): WardState { return wardStateImpl.call(this, ward) }

  writeWardState(ward: Mutable<MobState>, state: WardState): void { return writeWardStateImpl.call(this, ward, state) }

  wardEnergy(): number { return wardEnergyImpl.call(this) }

  maxWardEnergy(): number { return maxWardEnergyImpl.call(this) }

  zapWarding(item: Mutable<ItemState>, cell: Cell, charges: number): void { return zapWardingImpl.call(this, item, cell, charges) }

  spawnWard(cell: Cell, wandLevel: number): void { return spawnWardImpl.call(this, cell, wandLevel) }

  wardUpgrade(ward: Mutable<MobState>, wandLevel: number): void { return wardUpgradeImpl.call(this, ward, wandLevel) }

  wardHeal(ward: Mutable<MobState>, wandLevel: number, healFactor: number): void { return wardHealImpl.call(this, ward, wandLevel, healFactor) }

  /* ---------------------- WandOfLivingEarth ----------------------------- */

  rockArmorActor(): Mutable<ActorState> | undefined { return rockArmorActorImpl.call(this) }

  rockArmorState(): { wandLevel: number; armor: number; powerOfManyTurns: number } | null { return rockArmorStateImpl.call(this) }

  writeRockArmor(state: { wandLevel: number; armor: number; powerOfManyTurns: number }): void { return writeRockArmorImpl.call(this, state) }

  addRockArmor(wandLevel: number, toAdd: number): { wandLevel: number; armor: number } { return addRockArmorImpl.call(this, wandLevel, toAdd) }

  armorToGuardian(wandLevel: number): number { return armorToGuardianImpl.call(this, wandLevel) }

  detachRockArmor(): void { return detachRockArmorImpl.call(this) }

  earthGuardianState(guardian: MobState): EarthGuardianState { return earthGuardianStateImpl.call(this, guardian) }

  writeEarthGuardianState(guardian: Mutable<MobState>, state: EarthGuardianState): void { return writeEarthGuardianStateImpl.call(this, guardian, state) }

  setEarthGuardianInfo(guardian: Mutable<MobState>, wandLevel: number, healthToAdd: number): void { return setEarthGuardianInfoImpl.call(this, guardian, wandLevel, healthToAdd) }

  spawnEarthGuardian(cell: Cell, wandLevel: number, healthToAdd: number, powerOfManyTurns = 0): Mutable<MobState> { return spawnEarthGuardianImpl.call(this, cell, wandLevel, healthToAdd, powerOfManyTurns) }

  firstEarthGuardian(): Mutable<MobState> | undefined { return firstEarthGuardianImpl.call(this) }

  guardianAggro(guardian: Mutable<MobState>, target: CharState): void { return guardianAggroImpl.call(this, guardian, target) }

  zapLivingEarth(item: Mutable<ItemState>, bolt: BallisticaResult, charges: number): void { return zapLivingEarthImpl.call(this, item, bolt, charges) }

  /** `WandOfLivingEarth.onHit`: feed the guardian or the hero's RockArmor. */

  /** `WandOfTransfusion.onHit`: a free cast and a shield when the target is charmed by the attacker. */

  /** `WandOfWarding.onHit`: chance to heal every ward. */

  /**
   * `Wand.onHit` dispatch for the mages staff melee proc. Upstream only calls
   * it as a Battlemage, while the staff holds a wand.
   */

  /* --------------------- Ward / EarthGuardian AI ------------------------ */

  wardEnemy(ward: Mutable<MobState>, viewDistance: number): Mutable<MobState> | null { return wardEnemyImpl.call(this, ward, viewDistance) }

  wardTurn(ward: Mutable<MobState>): void { return wardTurnImpl.call(this, ward) }

  wardZap(ward: Mutable<MobState>, enemy: Mutable<MobState>, state: WardState): void { return wardZapImpl.call(this, ward, enemy, state) }

  /**
   * `EarthGuardian`'s `Mob.Hunting`/custom `Mob.Wandering`:
   * - it keeps chasing the last known target while the enemy is alive but out
   *   of FOV, and falls back to WANDERING once chooseEnemy returns null;
   * - the custom Wandering with no enemy in FOV transfers its HP into the
   *   hero's `RockArmor` and removes itself;
   * - otherwise it notices (detection chance) and fights like an intelligent
   *   ally (sleeping/wandering enemies are ignored).
   */

  /* ---------------------------------------------------------------------- */
  /* WandOfLightning / WandOfBlastWave zap branches                          */
  /* ---------------------------------------------------------------------- */

  wandDamageRoll(wand: NonNullable<ItemDefinition['wand']>, level: number): number { return wandDamageRollImpl.call(this, wand, level) }

  charAlive(actor: CharState): boolean { return charAliveImpl.call(this, actor) }

  charFlying(actor: CharState): boolean { return charFlyingImpl.call(this, actor) }

  levelAvoid(): boolean[] { return levelAvoidImpl.call(this) }

  zapLightning(
    item: Mutable<ItemState>,
    wand: NonNullable<ItemDefinition['wand']>,
    cell: Cell,
    charges: number,
  ): void { return zapLightningImpl.call(this, item, wand, cell, charges) }

  lightningArc(
    origin: Mutable<CharState>,
    affected: Mutable<CharState>[],
    arcs: { readonly from: number; readonly to: number }[],
    heroCharged: boolean,
  ): void { return lightningArcImpl.call(this, origin, affected, arcs, heroCharged) }

  zapBlastWave(
    item: Mutable<ItemState>,
    wand: NonNullable<ItemDefinition['wand']>,
    cell: Cell,
    charges: number,
  ): void { return zapBlastWaveImpl.call(this, item, wand, cell, charges) }

  resolveBlastPush(push: {
    readonly character: Mutable<CharState>
    readonly from: number
    readonly destination: number
    readonly distance: number
    readonly collided: boolean
    readonly collideDmg: boolean
    readonly closeDoors: boolean
    readonly deathCause?: string
  }): void { return resolveBlastPushImpl.call(this, push) }

  occupyPushedChar(character: Mutable<CharState>): void { return occupyPushedCharImpl.call(this, character) }

  trapTypeAt(cell: Cell): string | null { return trapTypeAtImpl.call(this, cell) }

  zapCorrosion(item: Mutable<ItemState>, target: Cell, charges: number): void { return zapCorrosionImpl.call(this, item, target, charges) }

  zapRegrowth(item: Mutable<ItemState>, target: Cell, charges: number): void { return zapRegrowthImpl.call(this, item, target, charges) }

  readRegrowthCharges(item: ItemState): { total: number; over: number } { return readRegrowthChargesImpl.call(this, item) }

  writeRegrowthCharges(item: Mutable<ItemState>, total: number, over: number): void { return writeRegrowthChargesImpl.call(this, item, total, over) }

  plantRegrowthSeed(seed: PlantSeedKind, cell: Cell): void { return plantRegrowthSeedImpl.call(this, seed, cell) }

  prolongRoots(target: Mutable<CharState>, turns: number): void { return prolongRootsImpl.call(this, target, turns) }

  applyCorrosion(target: Mutable<CharState>, duration: number, damage: number, source?: string | null): void { return applyCorrosionImpl.call(this, target, duration, damage, source) }

  charProperties(target: CharState): readonly string[] { return charPropertiesImpl.call(this, target) }

  /**
   * `WandOfFrost.onZap` through `wand-frost.ts`.
   *
   * The module owns heap freeze, Fire/EternalFire order, the damage roll
   * (including WandEmpower before the frozen-target check), the Chill damage
   * reduction and the post-damage Chill. This method only supplies the
   * authoritative world adapters and `Wand.wandUsed` (one charge, TIME_TO_ZAP):
   *   - `Heap.freeze` follows `wand-frost.ts` `freezeHeap`: MysteryMeat cooks
   *     into FrozenCarpaccio, non-unique potions shatter, live bomb fuses are
   *     removed, and an emptied heap is destroyed;
   *   - Fire is the ported `MapState.hazards` blob, so `Fire.clear` is
   *     `clearFireHazardCell`. The MagicalFireRoom `EternalFire` is painted as
   *     a fire hazard with a ~9999-turn budget (see rooms/special.ts), so the
   *     collision cell is already cleared by Fire.clear; the module's extra
   *     `EternalFire.clear(path[dist+1])` clears that next cell here too;
   *   - `Buff.affect(Chill)` extends an existing Chill instead of maxing it and
   *     a fresh Chill detaches Burning (Chill.attachTo);
   *   - Property.ICY/FROST is `resist(WandOfFrost.class)` 0.5 on the damage
   *     callback. No ported mob is immune to WandOfFrost itself.
   */
  freezeHeapAt(cell: number): boolean { return freezeHeapAtImpl.call(this, cell) }

  bombFuseFor(itemId: string): { readonly itemId: string } | null { return bombFuseForImpl.call(this, itemId) }

  freezeBombFuse(itemId: string): boolean { return freezeBombFuseImpl.call(this, itemId) }

  zapFrost(
    item: Mutable<ItemState>,
    bolt: { readonly collisionPos: number; readonly path: readonly number[]; readonly dist: number },
    charges: number,
  ): void { return zapFrostImpl.call(this, item, bolt, charges) }

  affectWandChill(target: Mutable<CharState>, turns: number): void { return affectWandChillImpl.call(this, target, turns) }

  cursedWandZap(item: Mutable<ItemState>, collision: Cell, charges: number): void { return cursedWandZapImpl.call(this, item, collision, charges) }
  cursedWandExtraEffect(item: Mutable<ItemState>, collision: Cell): void { return cursedWandExtraEffectImpl.call(this, item, collision) }

  cursedWandHost(item: Mutable<ItemState>, collision: Cell, originIsWand = true): CursedWandHost { return cursedWandHostImpl.call(this, item, collision, originIsWand) }
  cursedWandHostFor(user: Mutable<CharState>, item: Mutable<ItemState> | null, collision: Cell, originIsWand = false): CursedWandHost { return cursedWandHostImpl.call(this, item, collision, originIsWand, user) }

  pressCell(cell: Cell, hard = true): void { return pressCellImpl.call(this, cell, hard) }

  /* ---------------------------------------------------------------------- */
  /* Plant runtime (plants.ts PlantWorldContext adapter)                     */
  /* ---------------------------------------------------------------------- */
  levelPlants(): RuntimePlantState[] { return levelPlantsImpl.call(this) }

  writeLevelPlants(plants: readonly RuntimePlantState[]): void { return writeLevelPlantsImpl.call(this, plants) }

  plantAtCell(cell: number): RuntimePlantState | null { return plantAtCellImpl.call(this, cell) }

  storeLevelPlant(plant: RuntimePlantState): void { return storeLevelPlantImpl.call(this, plant) }

  uprootLevelPlant(cell: number): void { return uprootLevelPlantImpl.call(this, cell) }

  charAtCell(cell: number): Mutable<CharState> | null { return charAtCellImpl.call(this, cell) }

  plantHeroSpeed(): number { return plantHeroSpeedImpl.call(this) }

  plantMobState(ai: MobAiState): PlantMobState { return plantMobStateImpl.call(this, ai) }

  plantChar(actor: CharState): PlantChar { return plantCharImpl.call(this, actor) }

  mutablePlantChar(target: PlantChar): Mutable<CharState> | null { return mutablePlantCharImpl.call(this, target) }

  camouflageGlyphLevel(target: PlantChar): number { return camouflageGlyphLevelImpl.call(this, target) }

  activateCamouflage(target: PlantChar, level: number): void { return activateCamouflageImpl.call(this, target, level) }

  transitionCell(kind: 'entrance' | 'exit'): number { return transitionCellImpl.call(this, kind) }

  plantTrapAt(cell: number): PlantTrapInfo | null { return plantTrapAtImpl.call(this, cell) }

  discoverTrap(cell: number): void { return discoverTrapImpl.call(this, cell) }

  disarmTrap(cell: number): void { return disarmTrapImpl.call(this, cell) }

  clearWeb(cell: number): void { return clearWebImpl.call(this, cell) }

  enterDoor(cell: number): void { return enterDoorImpl.call(this, cell) }

  affectWell(cell: number): void { return affectWellImpl.call(this, cell) }

  plantRandomDestination(_actor: Mutable<CharState> | null): number { return plantRandomDestinationImpl.call(this, _actor) }

  beckonPlantMob(target: PlantChar, cell: number): void { return beckonPlantMobImpl.call(this, target, cell) }

  plantNaturalism(target: PlantChar): { readonly itemLevel: number; readonly cursed: boolean } | null { return plantNaturalismImpl.call(this, target) }

  plantChargeNaturalism(target: PlantChar): void { return plantChargeNaturalismImpl.call(this, target) }

  sandalsState(item: ItemState, data: ComponentState): SandalsState { return sandalsStateImpl.call(this, item, data) }

  chaliceRegenInput(): { level: number; cursed: boolean; artifactChargeMultiplier: number } | null { return chaliceRegenInputImpl.call(this) }

  detachPlantBuff(target: PlantChar, buff: PlantCuredBuff): void { return detachPlantBuffImpl.call(this, target, buff) }

  prolongNamedBuff(actor: Mutable<CharState>, kind: 'blindness' | 'cripple' | 'vertigo' | 'frost' | 'haste' | 'chill', turns: number): void { return prolongNamedBuffImpl.call(this, actor, kind, turns) }

  attachPlantBuff(actor: Mutable<CharState>, typeId: ContentId, componentId: ContentId, data: Mutable<JsonObject>, priority = -30): void { return attachPlantBuffImpl.call(this, actor, typeId, componentId, data, priority) }

  plantBarkskin(target: PlantChar, level: number): void { return plantBarkskinImpl.call(this, target, level) }

  plantEarthrootArmor(target: PlantChar, hitPoints: number): void { return plantEarthrootArmorImpl.call(this, target, hitPoints) }

  plantSungrassHealth(target: PlantChar, hitPoints: number): void { return plantSungrassHealthImpl.call(this, target, hitPoints) }

  plantImbue(target: PlantChar, kind: 'fire-imbue' | 'frost-imbue' | 'toxic-imbue', duration: number): void { return plantImbueImpl.call(this, target, kind, duration) }

  plantAdrenalineSurge(target: PlantChar, boost: number, interval: number): void { return plantAdrenalineSurgeImpl.call(this, target, boost, interval) }

  readTimeBubble(target: PlantChar): TimeBubbleState | null { return readTimeBubbleImpl.call(this, target) }

  writeTimeBubble(target: PlantChar, state: TimeBubbleState | null): void { return writeTimeBubbleImpl.call(this, target, state) }

  plantTimeBubble(target: PlantChar): void { return plantTimeBubbleImpl.call(this, target) }

  processTimeBubble(actor: Mutable<ActorState>, time: number): boolean { return processTimeBubbleImpl.call(this, actor, time) }

  disarmTimeBubbleOnHero(): void { return disarmTimeBubbleOnHeroImpl.call(this) }

  plantReturnOneFloor(): void { return plantReturnOneFloorImpl.call(this) }

  freezePlantCell(cell: number): void { return freezePlantCellImpl.call(this, cell) }

  drawPlantSeedDeck(): PlantSeedKind { return drawPlantSeedDeckImpl.call(this) }

  dropPlantItem(item: PlantDropItem, cell: number, _fromCell?: number): void { return dropPlantItemImpl.call(this, item, cell, _fromCell) }

  detachPlantSeed(seed: PlantSeedKind): void { return detachPlantSeedImpl.call(this, seed) }

  plantContext(): PlantWorldContext { return plantContextImpl.call(this) }

  teleportChar(actor: Mutable<CharState>, action: 'cursed-wand-teleport' | 'beacon-teleport' | 'phase-shift' | 'curse-displacing' | 'teleport-trap' = 'cursed-wand-teleport'): boolean { return teleportCharImpl.call(this, actor, action) }

  randomRespawnCell(_actor: Mutable<CharState> | null, excludedCell: number | null = null): number { return randomRespawnCellImpl.call(this, _actor, excludedCell) }

  wandProcFor(target: Mutable<CharState>, item: Mutable<ItemState>, chargesUsed: number): void { return wandProcForImpl.call(this, target, item, chargesUsed) }

  wandProcLevel(target: Mutable<CharState>, level: number, chargesUsed: number): void { return wandProcLevelImpl.call(this, target, level, chargesUsed) }

  cursedWandProc(target: Mutable<CharState>, item: Mutable<ItemState>): void { return cursedWandProcImpl.call(this, target, item) }
  mobCursedWandProc(user: Mutable<CharState>, collision: Cell, fromZap: boolean): void { return mobCursedWandProcImpl.call(this, user, collision, fromZap) }

  spawnCursedMirrorImages(cell: Cell, count: number): void { return spawnCursedMirrorImagesImpl.call(this, cell, count) }

  beckonAll(cell: Cell): void { return beckonAllImpl.call(this, cell) }

  curseHeroEquipment(): void { return curseHeroEquipmentImpl.call(this) }

  zapDisintegration(item: Mutable<ItemState>, cell: Cell, charges: number, wand: NonNullable<ItemDefinition['wand']>): void { return zapDisintegrationImpl.call(this, item, cell, charges, wand) }

  zapFireblast(item: Mutable<ItemState>, cell: Cell, charges: number): void { return zapFireblastImpl.call(this, item, cell, charges) }

  rechargeWands(): void { return rechargeWandsImpl.call(this) }

  momentumActor(target: { readonly id: number }): Mutable<ActorState> | undefined { return momentumActorImpl.call(this, target) }

  attachMomentum(target: Mutable<CharState>): Mutable<ActorState> { return attachMomentumImpl.call(this, target) }

  readMomentum(buff: ActorState): MomentumState { return readMomentumImpl.call(this, buff) }

  writeMomentum(buff: Mutable<ActorState>, state: MomentumState): void { return writeMomentumImpl.call(this, buff, state) }

  gainMomentumStack(target: Mutable<CharState>): void { return gainMomentumStackImpl.call(this, target) }

  momentumTurn(buff: Mutable<ActorState>, target: Mutable<CharState>): void { return momentumTurnImpl.call(this, buff, target) }

  move(actor: Mutable<CharState>, cell: number): void { return moveImpl.call(this, actor, cell) }

  vertigoTravel(actor: Mutable<CharState>, step: number): number | null { return vertigoTravelImpl.call(this, actor, step) }

  crystalGuardianParentSpeed(actor: CharState): number { return crystalGuardianParentSpeedImpl.call(this, actor) }
  crystalGuardianNextStep(mob: MobState, target: Cell): Cell | null { return crystalGuardianNextStepImpl.call(this, mob, target) }
  mobTravel(mob: Mutable<MobState>, step: number): boolean { return mobTravelImpl.call(this, mob, step) }

  heroTravel(step: number, cost: number): void { return heroTravelImpl.call(this, step, cost) }

  /**
   * Trap activation subset: WornDart, Chilling, Toxic, Ooze, Teleportation,
   * Alarm, Shocking, Burning, Explosive and Summoning.
   * Each uses the ported status/hazard/teleport/explosion primitives;
   * HazardAssistTracker and the blob-volume spread are simplified and
   * documented in TRAPS-234.
   */
  /**
   * `PrisonBossLevel.placeTrapsInTenguCell(fill)`. `Patch.generate(7,7,fill,0,
   * false)` has no clustering, so it is exactly 49 `Random.Float() < fill`
   * draws. The loop retries until the hero's patch distance sits between
   * `ceil(7*fill)` and `ceil(4+4*fill)`; the fill is lowered every 100 tries.
   */

  triggerTrap(cell: number): void { return triggerTrapImpl.call(this, cell) }

  activateTrapEffect(cell: number, typeId: string, trap: JsonObject, triggered = true): void { return activateTrapEffectImpl.call(this, cell, typeId, trap, triggered) }

  actorAt(cell: number): Mutable<CharState> | null { return actorAtImpl.call(this, cell) }

  nearestTrapTarget(cell: number): Mutable<CharState> | null { return nearestTrapTargetImpl.call(this, cell) }

  cellsWithin(cell: number, radius: number): number[] { return cellsWithinImpl.call(this, cell, radius) }

  flockTrap(cell: number): void { return flockTrapImpl.call(this, cell) }

  summoningTrap(cell: number): void { return summoningTrapImpl.call(this, cell) }

  gatewayTrap(trap: JsonObject, cell: number): void { return gatewayTrapImpl.call(this, trap, cell) }

  disarmingTrap(cell: number): void { return disarmingTrapImpl.call(this, cell) }

  cursingTrap(cell: number): void { return cursingTrapImpl.call(this, cell) }

  warpingTrap(cell: number): void { return warpingTrapImpl.call(this, cell) }

  geyserTrap(cell: number, centerDirection?: number): void { return geyserTrapImpl.call(this, cell, centerDirection) }

  distortionTrap(cell: number): void { return distortionTrapImpl.call(this, cell) }

  removeBuffs(target: Mutable<CharState>, typeId: string): void { return removeBuffsImpl.call(this, target, typeId) }

  pitfallTrap(cell: number): void { return pitfallTrapImpl.call(this, cell) }

  scheduleSinkHole(ignoreAllies: boolean): void { return scheduleSinkHoleImpl.call(this, ignoreAllies) }
  tickDelayedPit(): boolean { return tickDelayedPitImpl.call(this) }
  scheduleSuperNova(pos: number, harmsAllies: boolean): void { return scheduleSuperNovaImpl.call(this, pos, harmsAllies) }
  tickSuperNova(): void { return tickSuperNovaImpl.call(this) }
  scheduleGravityChaos(positiveOnly: boolean): void { return scheduleGravityChaosImpl.call(this, positiveOnly) }
  tickGravityChaos(): void { return tickGravityChaosImpl.call(this) }
  heroLandAfterFall(fellFrom: number): void { return heroLandAfterFallImpl.call(this, fellFrom) }

  autoTransition(): void { return autoTransitionImpl.call(this) }

  visibleHostile(): boolean {
    const map = this.map()
    return this.w.mobs.some(mob => mob.active && mob.hp > 0 && mob.alignment === 'enemy' && mob.levelId === this.w.currentLevelId && !!map.heroFov[mob.pos])
  }

  stackIntoInventory(item: Mutable<ItemState>, containerId: ItemId | null): void { return stackIntoInventoryImpl.call(this, item, containerId) }
  collectHeapItem(heap: Mutable<MapState['heaps'][number]>, id: string, automatic: boolean): boolean { return collectHeapItemImpl.call(this, heap, id, automatic) }

  autoPickup(): void { return autoPickupImpl.call(this) }
  setTerrain(cell: number, terrain: number): void { return setTerrainImpl.call(this, cell, terrain) }
  ensureLockedFloor(): void { return ensureLockedFloorImpl.call(this) }
  tickBoomerangReturn(): void { return tickBoomerangReturnImpl.call(this) }
  advance(): void { return advanceImpl.call(this) }
  interactCrystalSpire(spire: Mutable<MobState>): void { return interactCrystalSpireImpl.call(this, spire) }

  crystalSpireTurn(spire: Mutable<MobState>): void { return crystalSpireTurnImpl.call(this, spire) }

  mobTurn(mob: Mutable<MobState>): void { return mobTurnImpl.call(this, mob) }
  bestiarySeenOnSight(mob: Mutable<MobState>): void { return bestiarySeenOnSightImpl.call(this, mob) }
  throwCrystalActorItem(mob: Mutable<MobState>): void { return throwCrystalActorItemImpl.call(this, mob) }
  mobTurnWithSwarm(mob: Mutable<MobState>): void { return mobTurnWithSwarmImpl.call(this, mob) }
  tickChampionMob(mob: Mutable<MobState>): void { return tickChampionMobImpl.call(this, mob) }
  processSwarmIntel(mob: Mutable<MobState>, stateBefore: MobAiState): void { return processSwarmIntelImpl.call(this, mob, stateBefore) }
  isEyeType(typeId: ContentId): boolean { return isEyeTypeImpl.call(this, typeId) }
  isRipperDemonType(typeId: ContentId): boolean { return isRipperDemonTypeImpl.call(this, typeId) }
  eyePreTurn(mob: Mutable<MobState>): void { return eyePreTurnImpl.call(this, mob) }
  eyeRipperHit(attacker: Mutable<MobState>, defender: Mutable<CharState>, magic: boolean, accuracyMultiplier = 1): boolean { return eyeRipperHitImpl.call(this, attacker, defender, magic, accuracyMultiplier) }
  eyeHunt(mob: Mutable<MobState>, visible: boolean): void { return eyeHuntImpl.call(this, mob, visible) }
  eyeRipperChase(mob: Mutable<MobState>, visible: boolean): void { return eyeRipperChaseImpl.call(this, mob, visible) }
  ripperDemonHunt(mob: Mutable<MobState>, visible: boolean): void { return ripperDemonHuntImpl.call(this, mob, visible) }
  gnollGeomancerSapper(mob: MobState): Mutable<MobState> | undefined { return gnollGeomancerSapperImpl.call(this, mob) }

  interactGnollGeomancer(mob: Mutable<MobState>): void { return interactGnollGeomancerImpl.call(this, mob) }
  gnollGeomancerDash(mob: Mutable<MobState>): void { return gnollGeomancerDashImpl.call(this, mob) }
  gnollGeomancerTurn(mob: Mutable<MobState>): void { return gnollGeomancerTurnImpl.call(this, mob) }
  gnollSapperLosePartner(sapper: Mutable<MobState>): void { return gnollSapperLosePartnerImpl.call(this, sapper) }
  gnollSapperHunt(mob: Mutable<MobState>, enemy: Mutable<CharState>, visible: boolean): void { return gnollSapperHuntImpl.call(this, mob, enemy, visible) }
  gnollSapperThrow(mob: Mutable<MobState>, knocked = new Set<number>(), spend = true): void { return gnollSapperThrowImpl.call(this, mob, knocked, spend) }
  mobTurnAction(mob: Mutable<MobState>): void { return mobTurnActionImpl.call(this, mob) }
  amokTarget(mob: Mutable<MobState>): Mutable<CharState> | null { return amokTargetImpl.call(this, mob) }

  gnollGuardSapper(guard: MobState): MobState | null { return gnollGuardSapperImpl.call(this, guard) }

  gnollGuardCanAttack(guard: MobState, target: CharState): boolean { return gnollGuardCanAttackImpl.call(this, guard, target) }

  gnollExileTurn(mob: Mutable<MobState>, hero: Mutable<CharState>, visible: boolean): void { return gnollExileTurnImpl.call(this, mob, hero, visible) }

  gnollExileCanAttack(mob: MobState, target: CharState): boolean { return gnollExileCanAttackImpl.call(this, mob, target) }

  amokTurn(mob: Mutable<MobState>, target: Mutable<CharState>): void { return amokTurnImpl.call(this, mob, target) }

  aggressionTarget(mob: Mutable<MobState>): Mutable<CharState> | null { return aggressionTargetImpl.call(this, mob) }

  attachAggression(target: Mutable<CharState>): void { return attachAggressionImpl.call(this, target) }

  resetAggressionAggro(target: Mutable<CharState>): void { return resetAggressionAggroImpl.call(this, target) }

  attachMagicalSleep(mob: Mutable<MobState>): void { return attachMagicalSleepImpl.call(this, mob) }

  affectTerror(mob: Mutable<MobState>, turns = TERROR_DURATION): void { return affectTerrorImpl.call(this, mob, turns) }

  stoneOfClairvoyance(cell: Cell): void { return stoneOfClairvoyanceImpl.call(this, cell) }

  stoneOfFlock(cell: Cell): void { return stoneOfFlockImpl.call(this, cell) }

  stoneOfShock(cell: Cell): void { return stoneOfShockImpl.call(this, cell) }

  chargeWands(amount: number): void { return chargeWandsImpl.call(this, amount) }

  weaponStats(): NonNullable<ItemDefinition['weapon']> | undefined { return weaponStatsImpl.call(this) }
  fireContext(): FireContext { return fireContextImpl.call(this) }

  addHazard(kind: HazardKind, cells: readonly number[], turns: number, intensity?: readonly number[], strength?: number, source?: string): void { return addHazardImpl.call(this, kind, cells, turns, intensity, strength, source) }

  tickHazards(): void { return tickHazardsImpl.call(this) }

  triggerSacrificialFire(target: Mutable<CharState>): void { return triggerSacrificialFireImpl.call(this, target) }

  igniteFire(seeds: readonly { readonly cell: number; readonly intensity: number }[], add = false): void { return igniteFireImpl.call(this, seeds, add) }

  destroyTerrain(cell: number, action: 'fire-destroy' | 'explosion-destroy' | 'disintegration-destroy'): void { return destroyTerrainImpl.call(this, cell, action) }

  chillArea(cell: number, range: number): void { return chillAreaImpl.call(this, cell, range) }

  igniteArea(cell: number, range: number): void { return igniteAreaImpl.call(this, cell, range) }

  igniteBomb(cell: number, itemId: string, range: number): void { return igniteBombImpl.call(this, cell, itemId, range) }

  clearHazardsAround(cell: number, distance: number): void { return clearHazardsAroundImpl.call(this, cell, distance) }

  /** `Fire.clear(cell)` over the Web fire hazard. */

  /**
   * `Potion.splash`: clear the landing cell's Fire and detach Burning/Ooze from
   * an allied character standing there. Splash particles/sounds are not
   * gameplay state.
   */

  dm200Gas(mob: Mutable<MobState>, hero: Mutable<CharState>): void { return dm200GasImpl.call(this, mob, hero) }
  blinkAdjacent(mob: Mutable<MobState>): boolean { return blinkAdjacentImpl.call(this, mob) }
  teleportMob(mob: Mutable<MobState>, cell: number | null, action: string): void { return teleportMobImpl.call(this, mob, cell, action) }
  golemTeleport(golem: Mutable<MobState>): void { return golemTeleportImpl.call(this, golem) }
  necromancerSummon(mob: Mutable<MobState>): void { return necromancerSummonImpl.call(this, mob) }
  guardChain(guard: Mutable<MobState>, hero: Mutable<CharState>): boolean { return guardChainImpl.call(this, guard, hero) }
  crystalWispZap(mob: Mutable<MobState>, target: Mutable<CharState>): void { return crystalWispZapImpl.call(this, mob, target) }
  shamanZap(mob: Mutable<MobState>, hero: Mutable<CharState>): void { return shamanZapImpl.call(this, mob, hero) }
  magicBoltHits(from: Cell, to: Cell): boolean { return magicBoltHitsImpl.call(this, from, to) }
  retreatStep(mob: Mutable<MobState>): Cell | null { return retreatStepImpl.call(this, mob) }
  dm100Zap(mob: Mutable<MobState>, hero: Mutable<CharState>): void { return dm100ZapImpl.call(this, mob, hero) }
  isMimicTarget(target: { readonly typeId: string }): boolean { return isMimicTargetImpl.call(this, target) }

  comboActor(): Mutable<ActorState> | undefined { return comboActorImpl.call(this) }

  comboState(): ComboState | null { return comboStateImpl.call(this) }

  comboPoints(): ComboTalents { return comboPointsImpl.call(this) }

  removeBuffActor(actor: Mutable<ActorState>): void { return removeBuffActorImpl.call(this, actor) }

  writeCombo(state: ComboState | null): void { return writeComboImpl.call(this, state) }

  emitComboHit(target: Mutable<CharState>, result: ComboHitResult): void { return emitComboHitImpl.call(this, target, result) }

  recordComboHit(
    target: Mutable<CharState>,
    attackKind: 'melee' | 'thrown',
    targetAlignment: CombatAlignment,
    targetIsMimic: boolean,
  ): void { return recordComboHitImpl.call(this, target, attackKind, targetAlignment, targetIsMimic) }

  parryTrackerActor(): Mutable<ActorState> | undefined { return parryTrackerActorImpl.call(this) }

  attachParryTracker(): void { return attachParryTrackerImpl.call(this) }

  isCharmedBy(targetId: number, charmerId: number): boolean { return isCharmedByImpl.call(this, targetId, charmerId) }

  /** `Hero.defenseVerb` ParryTracker branch, invoked on the guaranteed miss. */

  heroCanAttack(enemy: Mutable<CharState> | null | undefined): boolean { return heroCanAttackImpl.call(this, enemy) }

  comboDecayFactor(): number { return comboDecayFactorImpl.call(this) }

  addComboTime(time: number): void { return addComboTimeImpl.call(this, time) }

  heroDrRoll(): number { return heroDrRollImpl.call(this) }

  heroDamageRoll(): number { return heroDamageRollImpl.call(this) }

  consumePhysicalEmpowerHit(): number { return consumePhysicalEmpowerHitImpl.call(this) }

  attachPhysicalEmpower(dmg: number, hits: number): void { return attachPhysicalEmpowerImpl.call(this, dmg, hits) }

  drRollFor(target: Mutable<CharState>): number { return drRollForImpl.call(this, target) }

  comboMoveCommand(move: ComboMoveId, targetId?: number): void { return comboMoveCommandImpl.call(this, move, targetId) }

  performComboAttack(enemy: Mutable<MobState>, move: ComboMoveId, state: ComboState): AttackOutcome { return performComboAttackImpl.call(this, enemy, move, state) }

  executeComboAttack(enemy: Mutable<MobState>, move: ComboMoveId, state: ComboState): void { return executeComboAttackImpl.call(this, enemy, move, state) }

  clobberOnHit(
    enemy: Mutable<MobState>,
    stateBeforeHit: ComboState,
    outcome: AttackOutcome,
  ): void { return clobberOnHitImpl.call(this, enemy, stateBeforeHit, outcome) }

  crushAoe(state: ComboState, primary: Mutable<MobState>): void { return crushAoeImpl.call(this, state, primary) }

  furyFollowups(enemy: Mutable<MobState>, state: ComboState, hitsLeft: number): void { return furyFollowupsImpl.call(this, enemy, state, hitsLeft) }

  applyComboLethalDefense(): void { return applyComboLethalDefenseImpl.call(this) }

  /**
   * `Char.attack`. The legacy numeric signature is kept for the existing
   * call sites, all of which pass upstream `dmgMulti`/`accMulti` (Spectral
   * Blades, Elemental Strike, Monk abilities, Whip, Smite). Those are now
   * normalized to `AttackOptions`, so dmgMulti applies BEFORE armor exactly
   * like Char.java L410-L483 instead of the old post-armor approximation.
   */
  /**
   * Crystal.proc: durability loss, flaw/crack/shatter thresholds, then the
   * 33% arcane bonus damage. MissileWeapon durability piggybacking and the
   * ghost-hero branch are not modeled.
   */

  enchantProcContext(): EnchantProcContext { return enchantProcContextImpl.call(this) }

  readScroll(id: string, cell?: number): void { return readScrollEngineImpl.call(this, id, cell) }

  tickCrystalRepair(): void { return tickCrystalRepairEngineImpl.call(this) }

  /** Corrupting kill conversion (enchant-procs.ts). */

  shatterPotion(cell: number, typeId: string): void { return shatterPotionEngineImpl.call(this, cell, typeId) }

  earthGuardianTurn(guardian: Mutable<MobState>): void { return earthGuardianTurnEngineImpl.call(this, guardian) }

  /** Corrupting: Multiplicity-style duplicate converted to a permanent ally. */

  tickConservedDamage(): void { return tickConservedDamageEngineImpl.call(this) }

  attack(attacker: Mutable<CharState>, defender: Mutable<CharState>, options?: AttackOptions): AttackOutcome
  attack(attacker: Mutable<CharState>, defender: Mutable<CharState>, damageMultiplier?: number, accuracyMultiplier?: number): AttackOutcome
  attack(attacker: Mutable<CharState>, defender: Mutable<CharState>, options: AttackOptions, accuracyMultiplier: undefined, comboMove: ComboMoveId): AttackOutcome
  attack(attacker: Mutable<CharState>, defender: Mutable<CharState>, optionsOrMultiplier: AttackOptions | number = {}, legacyAccuracyMultiplier = 1, comboMove?: ComboMoveId): AttackOutcome { return attackEngineImpl.call(this, attacker, defender, optionsOrMultiplier, legacyAccuracyMultiplier, comboMove) }

  damage(target: Mutable<CharState>, amount: number, source: CharState | null, physical = false, options: { readonly skipVulnerable?: boolean; readonly skipWandEmpower?: boolean; readonly skipLifelink?: boolean; readonly sourceBuff?: string; readonly noBlock?: boolean; readonly hitReason?: string; readonly deferred?: number; readonly magicDeath?: 'friendly' | 'enemy' | 'falling'; readonly trackers?: import('./weapon-trackers').WeaponDamageTrackers } = {}): void { return damageEngineImpl.call(this, target, amount, source, physical, options) }

  revealMimic(mob: Mutable<MobState>): void { return revealMimicImpl.call(this, mob) }

  thiefEscape(thief: Mutable<MobState>): void { return thiefEscapeImpl.call(this, thief) }
  dropThiefItem(thief: Mutable<MobState>): void { return dropThiefItemImpl.call(this, thief) }
  /* ------------------------- Tengu / DM-300 arenas ------------------------- */
  bossArenaData(): Mutable<JsonObject> | undefined { return bossArenaDataImpl.call(this) }
  prisonFightState(): PrisonFightState { return prisonFightStateImpl.call(this) }
  setPrisonFightState(state: PrisonFightState): void { return setPrisonFightStateImpl.call(this, state) }
  prisonInside(cell: number, area: { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }): boolean { return prisonInsideImpl.call(this, cell, area) }
  randomTenguCellPos(): number { return randomTenguCellPosImpl.call(this) }
  storePrisonItems(area: { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number } | null): void { return storePrisonItemsImpl.call(this, area) }

  clearPrisonEntities(area: { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number } | null): void { return clearPrisonEntitiesImpl.call(this, area) }
  applyPrisonBossPhase(phase: PrisonBossPhase, target?: Mutable<MapState>): void { return applyPrisonBossPhaseImpl.call(this, phase, target) }
  initializeBossFloorState(map: MapState, mobs: readonly MobState[]): void { return initializeBossFloorStateImpl.call(this, map, mobs) }
  bossArenaEntry(): boolean { return bossArenaEntryImpl.call(this) }
  startTenguFight(): void { return startTenguFightImpl.call(this) }

  enterTenguArena(): void { return enterTenguArenaImpl.call(this) }

  tenguTryAbility(tengu: Mutable<MobState>): boolean { return tenguTryAbilityImpl.call(this, tengu) }
  /** `Tengu.jump()` while `PrisonBossLevel.State.FIGHT_START`. */

  sealCavesBossArena(): void { return sealCavesBossArenaImpl.call(this) }
  sealCityBossArena(): void { return sealCityBossArenaImpl.call(this) }
  sealHallsBossArena(): void { return sealHallsBossArenaImpl.call(this) }
  /** `DemonSpawner.act`: spawning precedes the passive Mob tick. */
  vaultSentryTurn(mob: Mutable<MobState>): void { return vaultSentryTurnImpl.call(this, mob) }
  vaultLaserTurn(mob: Mutable<MobState>): void { return vaultLaserTurnImpl.call(this, mob) }

  demonSpawnerTurn(mob: Mutable<MobState>): void { return demonSpawnerTurnImpl.call(this, mob) }
  rollYogFistSummons(depth: number): ContentId[] { return rollYogFistSummonsImpl.call(this, depth) }
  pylonEnergyCells(): number[] { return pylonEnergyCellsImpl.call(this) }
  setPylonEnergy(cells: readonly number[], sourceId: number | null): void { return setPylonEnergyImpl.call(this, cells, sourceId) }
  clearPylonEnergy(): void { return clearPylonEnergyImpl.call(this) }

  tickPylonEnergy(): void { return tickPylonEnergyImpl.call(this) }
  tickFallingRocks(): void { return tickFallingRocksImpl.call(this) }
  dm300VentGas(mob: Mutable<MobState>, hero: Mutable<CharState>): void { return dm300VentGasImpl.call(this, mob, hero) }
  dm300DropRocks(mob: Mutable<MobState>): void { return dm300DropRocksImpl.call(this, mob) }
  dm300Dig(mob: Mutable<MobState>): boolean { return dm300DigImpl.call(this, mob) }
  unsealBossArena(): void { return unsealBossArenaImpl.call(this) }
  isYogFist(typeId: string): boolean { return isYogFistImpl.call(this, typeId) }
  isDwarfKingMinion(typeId: string): boolean { return isDwarfKingMinionImpl.call(this, typeId) }
  findYogFist(levelId: LevelId | null): Mutable<MobState> | null { return findYogFistImpl.call(this, levelId) }

  hallsEntranceCell(): number { return hallsEntranceCellImpl.call(this) }
  addLockedFloorTime(amount: number): void { return addLockedFloorTimeImpl.call(this, amount) }
  dwarfKingPreTurn(king: Mutable<MobState>): boolean { return dwarfKingPreTurnImpl.call(this, king) }
  dwarfKingPhaseTwoTurn(king: Mutable<MobState>): void { return dwarfKingPhaseTwoTurnImpl.call(this, king) }
  dwarfKingTypeFor(kind: 'ghoul' | 'monk' | 'warlock' | 'golem'): ContentId { return dwarfKingTypeForImpl.call(this, kind) }
  dwarfKingSubjects(king: MobState): Mutable<MobState>[] { return dwarfKingSubjectsImpl.call(this, king) }
  dwarfKingSummoningPos(king: MobState): number { return dwarfKingSummoningPosImpl.call(this, king) }
  dwarfKingScheduleSubject(king: Mutable<MobState>, delay: number): boolean { return dwarfKingScheduleSubjectImpl.call(this, king, delay) }
  dwarfKingScheduleSummon(king: Mutable<MobState>, typeId: ContentId, delay: number): boolean { return dwarfKingScheduleSummonImpl.call(this, king, typeId, delay) }
  tickBossSummons(): void { return tickBossSummonsImpl.call(this) }
  dwarfKingResolveSummon(king: Mutable<MobState>, typeId: ContentId, targetPos: number): void { return dwarfKingResolveSummonImpl.call(this, king, typeId, targetPos) }
  dwarfKingKingDamagerHit(king: Mutable<MobState>): void { return dwarfKingKingDamagerHitImpl.call(this, king) }
  dwarfKingBreakBarrier(king: Mutable<MobState>): void { return dwarfKingBreakBarrierImpl.call(this, king) }
  dwarfKingLifeLink(king: Mutable<MobState>): boolean { return dwarfKingLifeLinkImpl.call(this, king) }
  expireDwarfKingLifelinks(king: Mutable<MobState>): void { return expireDwarfKingLifelinksImpl.call(this, king) }
  dwarfKingTeleport(king: Mutable<MobState>): boolean { return dwarfKingTeleportImpl.call(this, king) }

  yogPreTurn(yog: Mutable<MobState>): boolean { return yogPreTurnImpl.call(this, yog) }
  yogNotice(yog: Mutable<MobState>): void { return yogNoticeImpl.call(this, yog) }
  yogScheduleDeathRays(yog: Mutable<MobState>): void { return yogScheduleDeathRaysImpl.call(this, yog) }
  yogFireDeathRays(yog: Mutable<MobState>): void { return yogFireDeathRaysImpl.call(this, yog) }
  yogSummonOnce(yog: Mutable<MobState>): boolean { return yogSummonOnceImpl.call(this, yog) }

  yogProcessFistDeath(yog: Mutable<MobState>): void { return yogProcessFistDeathImpl.call(this, yog) }
  yogFistPreTurn(fist: Mutable<MobState>): boolean { return yogFistPreTurnImpl.call(this, fist) }
  yogFistZap(fist: Mutable<MobState>, hero: Mutable<CharState>): void { return yogFistZapImpl.call(this, fist, hero) }
  fistHit(fist: Mutable<MobState>, hero: Mutable<CharState>): boolean { return fistHitImpl.call(this, fist, hero) }
  yogFistAfterTurn(fist: Mutable<MobState>): void { return yogFistAfterTurnImpl.call(this, fist) }

  yogCanSpreadGrass(cell: number): boolean { return yogCanSpreadGrassImpl.call(this, cell) }
  bossPreTurn(mob: Mutable<MobState>): boolean { return bossPreTurnImpl.call(this, mob) }

  despawnMob(mob: Mutable<MobState>): void { return despawnMobImpl.call(this, mob) }

  die(target: Mutable<CharState>, options: { readonly suppressDrops?: boolean; readonly skipBestiary?: boolean; readonly cause?: 'chasm' } = {}): void { return dieImpl.call(this, target, options) }
  gainItemIdentificationOnExp(levelPercent: number): void { return gainItemIdentificationOnExpImpl.call(this, levelPercent) }

  /** `Hero.die` unblessed ankh branch: show WndResurrect (engine-ankh.ts). */
  beginAnkhResurrect(ankh: Mutable<ItemState>): void { return beginAnkhResurrectImpl.call(this, ankh) }

  /** `LostBackpack.doPickUp`: detach LostInventory and restore the slots. */
  restoreLostInventory(): void { return restoreLostInventoryImpl.call(this) }

  /** `Notes.add(Landmark, depth)`: one record per landmark and floor. */
  noteLandmark(landmark: Landmark, depth: number = this.map().depth): boolean {
    return addLandmarkToSystems(this.w.systems, landmark, depth)
  }

  /** `Notes.remove(Landmark, depth)`. */
  unnoteLandmark(landmark: Landmark, depth: number = this.map().depth): boolean {
    return removeLandmarkFromSystems(this.w.systems, landmark, depth)
  }

  /**
   * `Mob.rollToDropLoot` for the simple pinned loot rules (fixed chance plus
   * one class/category). Skeleton/Guard/Slime/Swarm/Bat/Necromancer use
   * LimitedDrops counters that this port does not track yet, and Piranha/
   * RotLasher/GreatCrab are handled by their own die() branches.
   */
  /**
   * Blooming.proc effect: plant grass at the defender and its neighbours.
   * The proc roll itself is the shared enchant gate (documented port style);
   * the fractional plant count and Random.shuffle draws are upstream.
   */

  applyLuckProc(defender: CharState, weaponLevel: number, catalyst: number): void { return applyLuckProcEngineImpl.call(this, defender, weaponLevel, catalyst) }

  dropLuckProcLoot(mob: Mutable<MobState>, level: number): void { return dropLuckProcLootEngineImpl.call(this, mob, level) }

  /** RingOfWealth.genConsumableDrop(level); one Float then the tier switch. */
  genConsumableDrop(level: number, origin: number): { typeId: ContentId; quantity: number } | null { return genConsumableDropImpl.call(this, level, origin) }

  wealthLootContext(): WealthLootContext { return wealthLootContextImpl.call(this) }
  wealthBonus(): number { return wealthBonusImpl.call(this) }

  wealthEquipBonus(): number { return wealthEquipBonusImpl.call(this) }

  wealthTracker(create = false): Mutable<ComponentState> | undefined { return wealthTrackerImpl.call(this, create) }

  tryForBonusDrop(pos: number, rolls: number): void { return tryForBonusDropImpl.call(this, pos, rolls) }

  genEquipmentDrop(level: number, origin: number): WealthEquipmentDrop | null { return genEquipmentDropImpl.call(this, level, origin) }
  randomSupportedWeaponEnchantment(): string { return randomSupportedWeaponEnchantmentEngineImpl.call(this) }
  enchantPowerMultiplier(): number { return enchantPowerMultiplierImpl.call(this) }

  projectingReachBonus(): number { return projectingReachBonusImpl.call(this) }

  dropSimpleMobLoot(mob: Mutable<MobState>, suppress: boolean): void { return dropSimpleMobLootEngineImpl.call(this, mob, suppress) }

  /** `HermitCrab.rollToDropLoot`'s guaranteed armor after the ordinary roll. */
  dropGuaranteedArmorLoot(mob: Mutable<MobState>): void { return dropGuaranteedArmorLootEngineImpl.call(this, mob) }

  /** `CausticSlime.rollToDropLoot`'s guaranteed GooBlob on a neighbour cell. */
  dropGuaranteedGooBlobLoot(mob: Mutable<MobState>): void { return dropGuaranteedGooBlobLootEngineImpl.call(this, mob) }

  dropGnollExileLoot(mob: Mutable<MobState>): void { return dropGnollExileLootEngineImpl.call(this, mob) }

  /** `Mob.rollToDropLoot` for a still-enemy mob being converted to an ally. */
  rollToDropLoot(mob: Mutable<MobState>): void { return rollToDropLootImpl.call(this, mob) }

  mobLootDropBonus(): number { return mobLootDropBonusEngineImpl.call(this) }

  dropHallsMobLoot(mob: MobState, suppress: boolean): void { return dropHallsMobLootImpl.call(this, mob, suppress) }
  trinketLevel(id: TrinketId): number { return trinketLevelImpl.call(this, id) }
  hasBuff(actor: { readonly id: number }, typeId: string): boolean { return hasBuffImpl.call(this, actor, typeId) }
  addCharm(target: Mutable<CharState>, charmer: Mutable<CharState>, left: number, options?: CharmOptions): void { return addCharmImpl.call(this, target, charmer, left, options) }
  recoverCharm(target: Mutable<CharState>, source: CharState | null): void { return recoverCharmImpl.call(this, target, source) }
  isCleansed(target: Mutable<CharState>): boolean { return isCleansedImpl.call(this, target) }
  cleanseActor(target: Mutable<CharState>, duration = 5): void { return cleanseActorImpl.call(this, target, duration) }
  detachNegativeBuffs(target: Mutable<CharState>): boolean { return detachNegativeBuffsImpl.call(this, target) }
  prolongBuff(target: Mutable<CharState>, kind: 'haste', turns: number): void { return prolongBuffImpl.call(this, target, kind, turns) }
  addBuff(target: Mutable<CharState>, kind: 'healing' | 'ooze' | 'bleeding' | 'poison' | 'burning' | 'weakness' | 'vulnerable' | 'cripple' | 'blindness' | 'chill' | 'frost' | 'hex' | 'haste' | 'amok' | 'vertigo' | 'daze' | 'slow' | 'paralysis' | 'doom', left: number): void { return addBuffImpl.call(this, target, kind, left) }
  markBleedSource(target: Mutable<CharState>, source: 'chasm' | 'sacrificial', left: number): void { return markBleedSourceImpl.call(this, target, source, left) }
  setBleeding(target: Mutable<CharState>, level: number, source: 'vorpal' | 'chasm' | 'sacrificial'): void { return setBleedingImpl.call(this, target, level, source) }
  attachTimedBuff(
    target: Mutable<CharState>,
    typeId: ContentId,
    componentTypeId: ContentId,
    turns: number,
    extra: Mutable<JsonObject> = {},
  ): void { return attachTimedBuffImpl.call(this, target, typeId, componentTypeId, turns, extra) }

  upsertTimedBuff(
    target: Mutable<CharState>,
    typeId: ContentId,
    componentTypeId: ContentId,
    left: number,
    extra: Mutable<JsonObject> = {},
    mode: 'set' | 'add' | 'max' = 'set',
  ): Mutable<ActorState> { return upsertTimedBuffImpl.call(this, target, typeId, componentTypeId, left, extra, mode) }

  applyBarrier(target: Mutable<CharState>, shield: number): void { return applyBarrierImpl.call(this, target, shield) }

  incBarrierShield(target: Mutable<CharState>, amount: number): void { return incBarrierShieldImpl.call(this, target, amount) }

  applyBarrierActor(target: Mutable<CharState>): void { return applyBarrierActorImpl.call(this, target) }

  useRemainsItem(item: Mutable<ItemState>): void { return useRemainsItemImpl.call(this, item) }

  bowFragmentGrass(hero: Mutable<HeroState>): void { return bowFragmentGrassImpl.call(this, hero) }

  applyBarkskin(target: Mutable<HeroState>, level: number, interval: number): void { return applyBarkskinImpl.call(this, target, level, interval) }

  magicalSightActive(target: CharState): boolean { return magicalSightActiveImpl.call(this, target) }

  divineInspirationTiers(): readonly (1 | 2 | 3 | 4)[] { return divineInspirationTiersImpl.call(this) }

  boostDivineTier(tier: 1 | 2 | 3 | 4): void { return boostDivineTierImpl.call(this, tier) }

  /** `Freezing.affect`: Frost 30 turns in water / 10 otherwise, prolonging. */

  /** `Frost.detach` is handled by the existing detachFrost path. */

  removeBuffType(target: Mutable<CharState>, typeId: string): void { return removeBuffTypeImpl.call(this, target, typeId) }
  /* ---------------------------------------------------------------------- */
  /* AscensionChallenge engine adapter (actors/buffs/AscensionChallenge)    */
  /* ---------------------------------------------------------------------- */

  ascensionContext(): AscensionContext { return ascensionContextImpl.call(this) }

  heroCarriesAmulet(): boolean { return heroCarriesAmuletImpl.call(this) }

  resetAscensionMob(mobId: ActorId): boolean { return resetAscensionMobImpl.call(this, mobId) }

  spawnAscensionMob(distanceLimit: number): AscensionSpawnOutcome { return spawnAscensionMobImpl.call(this, distanceLimit) }

  spawnSacrificialMob(distanceLimit: number): boolean { return spawnSacrificialMobImpl.call(this, distanceLimit) }

  ascensionOnMobAdded(mob: Mutable<MobState>): void { return ascensionOnMobAddedImpl.call(this, mob) }

  setHealing(targetId: ActorId, amount: number, percentPerTick: number, flatPerTick: number, vialLevel = -1): void { return setHealingImpl.call(this, targetId, amount, percentPerTick, flatPerTick, vialLevel) }

  miningRespawnerTurn(actor: Mutable<ActorState>): void { return miningRespawnerTurnImpl.call(this, actor) }

  buffTurn(buff: Mutable<ActorState>): void { return buffTurnImpl.call(this, buff) }
  survival(): SurvivalState { return survivalImpl.call(this) }
  wellFedActor(): Mutable<ActorState> | undefined { return wellFedActorImpl.call(this) }
  hasWellFed(): boolean { return hasWellFedImpl.call(this) }
  attachWellFed(): void { return attachWellFedImpl.call(this) }
  commitSurvival(result: SurvivalTickResult): void { return commitSurvivalImpl.call(this, result) }
  survivalTurn(buff: Mutable<ActorState>): void { return survivalTurnImpl.call(this, buff) }
  owned(id: string): Mutable<ItemState> { return ownedImpl.call(this, id) }
  bagDefinition(item: ItemState): NonNullable<ItemDefinition['bag']> | null { return bagDefinitionImpl.call(this, item) }

  /* ------------------------------ Quick slot ------------------------------ */

  quickslots(): readonly (QuickslotEntry | null)[] { return quickslotsImpl.call(this) }
  quickSlot(slot: number, itemId?: ItemId): void { return quickSlotCommandImpl.call(this, slot, itemId) }
  useQuickslot(slot: number): boolean { return useQuickslotCommandImpl.call(this, slot) }
  pruneQuickslots(): void { return pruneQuickslotsImpl.call(this) }

  bagAcceptsItem(bagDef: NonNullable<ItemDefinition['bag']>, itemDef: ItemDefinition): boolean { return bagAcceptsItemImpl.call(this, bagDef, itemDef) }

  containerItems(containerId: string | null): Mutable<ItemState>[] { return containerItemsImpl.call(this, containerId) }

  containerCanHold(containerId: string | null, capacity: number, item: ItemState, itemDef: ItemDefinition): boolean { return containerCanHoldImpl.call(this, containerId, capacity, item, itemDef) }

  bagCanHold(bag: ItemState, item: ItemState): boolean { return bagCanHoldImpl.call(this, bag, item) }

  backpackCapacity(): number { return backpackCapacityImpl.call(this) }

  containerFor(item: ItemState): string | null | undefined { return containerForImpl.call(this, item) }

  grabBagItems(bag: Mutable<ItemState>): void { return grabBagItemsImpl.call(this, bag) }

  refillBag(containerId: string | null): void { return refillBagImpl.call(this, containerId) }

  liquidNature(): void { return liquidNatureImpl.call(this) }
  shuffle<T>(values: T[]): void { return shuffleImpl.call(this, values) }
  consume(item: Mutable<ItemState>, action: 'consume' | 'eat' | 'drink' | 'read' | 'throw' = 'consume'): void { return consumeImpl.call(this, item, action) }

  throwPlantSeed(item: Mutable<ItemState>, cell: Cell, seed: PlantSeedKind): void { return throwPlantSeedImpl.call(this, item, cell, seed) }

  /* ------------------- CeremonialCandle ritual (type 2) ------------------- */

  ceremonialCandleComponent(item: ItemState): Mutable<ComponentState> | undefined { return ceremonialCandleComponentImpl.call(this, item) }

  setCeremonialCandleAflame(item: ItemState, aflame: boolean): void { return setCeremonialCandleAflameImpl.call(this, item, aflame) }

  checkCeremonialCandles(): void { return checkCeremonialCandlesImpl.call(this) }

  throwCeremonialCandle(item: Mutable<ItemState>, cell: Cell): void { return throwCeremonialCandleImpl.call(this, item, cell) }

  throwBlandfruit(item: Mutable<ItemState>, cell: Cell): boolean { return throwBlandfruitImpl.call(this, item, cell) }

  throwItem(id: string, cell: Cell, shoot = false, markShot?: SnipersMarkShot): void { return throwItemImpl.call(this, id, cell, shoot, markShot) }
  applyThrownMissileHit(args: {
    readonly item: Mutable<ItemState>
    readonly target: Mutable<CharState>
    readonly attackProfile: CombatProfile
    readonly isBow: boolean
    readonly dart: boolean
    readonly dartContext: { readonly crossbowLevel: number | null; readonly charged: boolean } | null
    readonly momentumDamage: number
    readonly momentumAccuracy: number
    readonly naturesPower?: boolean
  }): boolean { return applyThrownMissileHitImpl.call(this, args) }

  throwForceCube(
    item: Mutable<ItemState>,
    shot: BallisticaResult,
    attack: { readonly attackProfile: CombatProfile; readonly momentumDamage: number; readonly momentumAccuracy: number },
  ): void { return throwForceCubeImpl.call(this, item, shot, attack) }

  /* ------------------------- Darts / Crossbow ------------------------- */

  crossbowForDarts(): Mutable<ItemState> | null { return crossbowForDartsImpl.call(this) }

  dartCrossbowLevel(): number | null { return dartCrossbowLevelImpl.call(this) }

  sharpshootingLevelBonus(): number { return sharpshootingLevelBonusImpl.call(this) }

  dartLevel(item: ItemState): number { return dartLevelImpl.call(this, item) }

  clearCrossbowCharge(action: 'spent' | 'expired' | 'melee', target: Mutable<CharState> | null = null): void { return clearCrossbowChargeImpl.call(this, action, target) }

  syncCrossbowCharge(): void { return syncCrossbowChargeImpl.call(this) }

  /**
   * `Crossbow.proc` -> `Weapon.proc`: run the crossbow's enchantment chain on a
   * dart hit and return the aggregate damage/tracker outcome. The separate
   * charged-shot melee knockback lives in `crossbowChargedMeleeProc`.
   */

  applyCrossbowEnchantProc(target: Mutable<CharState>, damage: number): WeaponEnchantProcOutcome { return applyCrossbowEnchantProcImpl.call(this, target, damage) }

  dartProc(item: Mutable<ItemState>, defender: Mutable<CharState>, damage: number, processingChargedShot: boolean, result?: DartProcResult): boolean { return dartProcImpl.call(this, item, defender, damage, processingChargedShot, result) }

  processChargedShot(item: Mutable<ItemState>, primary: Mutable<CharState>, damage: number, center: number): void { return processChargedShotImpl.call(this, item, primary, damage, center) }

  displacingDartTeleport(defender: Mutable<CharState>): void { return displacingDartTeleportImpl.call(this, defender) }

  cleanseDartPositiveBuffs(target: Mutable<CharState>): void { return cleanseDartPositiveBuffsImpl.call(this, target) }

  cureActor(target: Mutable<CharState>): void { return cureActorImpl.call(this, target) }

  dartBlessTarget(target: Mutable<CharState>): void { return dartBlessTargetImpl.call(this, target) }

  placeHeapItem(item: Mutable<ItemState>, cell: number): void { return placeHeapItemImpl.call(this, item, cell) }

  finishDartThrow(
    item: Mutable<ItemState>,
    target: Mutable<CharState> | null,
    shot: BallisticaResult,
    context: { readonly crossbowLevel: number | null; readonly charged: boolean },
    hit: boolean,
  ): void { return finishDartThrowImpl.call(this, item, target, shot, context, hit) }

  dartTipStart(item: Mutable<ItemState>): void { return dartTipStartImpl.call(this, item) }

  dartTipOptions(item: Mutable<ItemState>, seed: Mutable<ItemState>): void { return dartTipOptionsImpl.call(this, item, seed) }

  applyDartTip(item: Mutable<ItemState>, seed: Mutable<ItemState>, option: 'all' | 'two' | 'one'): void { return applyDartTipImpl.call(this, item, seed, option) }

  dartCleanStart(item: Mutable<ItemState>): void { return dartCleanStartImpl.call(this, item) }

  applyDartClean(item: Mutable<ItemState>, option: 'all' | 'one'): void { return applyDartCleanImpl.call(this, item, option) }

  detachStackUnits(item: Mutable<ItemState>, units: number): void { return detachStackUnitsImpl.call(this, item, units) }

  giveCreatedItemToHero(typeId: ContentId, quantity: number): Mutable<ItemState> { return giveCreatedItemToHeroImpl.call(this, typeId, quantity) }

  wellAt(cell: Cell): 'health' | 'awareness' | null { return wellAtImpl.call(this, cell) }

  applyWell(cell: Cell, kind: 'health' | 'awareness', item: Mutable<ItemState>): boolean { return applyWellImpl.call(this, cell, kind, item) }

  revealSecretDoor(cell: Cell): void { return revealSecretDoorImpl.call(this, cell) }
  search(): void { return searchImpl.call(this) }
  bombContext(): BombContext { return bombContextImpl.call(this) }

  throwBomb(item: Mutable<ItemState>, cell: Cell, bomb: NonNullable<ItemDefinition['bomb']>): void { return throwBombImpl.call(this, item, cell, bomb) }

  snuffBombFuse(itemId: string): void { return snuffBombFuseImpl.call(this, itemId) }

  nextBombFuse(): BombFuse | null { return nextBombFuseImpl.call(this) }

  detonateDueBombs(): void { return detonateDueBombsImpl.call(this) }

  healTarget(target: Mutable<CharState>): void { return healTargetImpl.call(this, target) }

  cureTarget(target: Mutable<CharState>): void { return cureTargetImpl.call(this, target) }

  plantSeed(seed: PlantSeedKind, cell: Cell): void { return plantSeedImpl.call(this, seed, cell) }

  beckonMobs(cell: Cell): void { return beckonMobsImpl.call(this, cell) }

  spawnSheep(cell: Cell, lifespan: number): number { return spawnSheepImpl.call(this, cell, lifespan) }

  stats(): Mutable<RunStatistics> { return statsImpl.call(this) }

  addQuestScore(slot: 0 | 1 | 2 | 3 | 4, delta: number): void { return addQuestScoreImpl.call(this, slot, delta) }

  addBossScore(slot: 0 | 1 | 2 | 3 | 4, delta: number): void { return addBossScoreImpl.call(this, slot, delta) }

  bonesBelongings(): BonesBelongings { return bonesBelongingsImpl.call(this) }

  pendingBones(depth: number, branch: number): readonly BonesLootDescriptor[] | null { return pendingBonesImpl.call(this, depth, branch) }

  recordHeroDeathCause(): void { return recordHeroDeathCauseImpl.call(this) }

  floorExploreFacts(): import('./explore-score').ExploreScoreFacts | null { return floorExploreFactsImpl.call(this) }

  levelExplorePercent(): number | null { return levelExplorePercentImpl.call(this) }

  recordLevelExplored(): void { return recordLevelExploredImpl.call(this) }

  recordBonesLeave(): void { return recordBonesLeaveImpl.call(this) }

  /**
   * `Badges.displayBadge` side effect reduced to its authoritative part: when a
   * run-local condition is met, add the badge to the persistent LOCAL set. The
   * global profile/banner is an adapter concern; the engine never writes
   * browser storage. Unimplemented validators never reach this method.
   */
  heroCarriesRemains(): boolean { return heroCarriesRemainsImpl.call(this) }

  validateRunBadges(): void { return validateRunBadgesImpl.call(this) }

  unlockRunBadges(ids: readonly RunBadgeId[]): void { return unlockRunBadgesImpl.call(this, ids) }

  alchemyEnergyState(create = false): Mutable<ComponentState> | undefined { return alchemyEnergyStateImpl.call(this, create) }

  addAlchemyEnergy(amount: number): void { return addAlchemyEnergyImpl.call(this, amount) }

  catalystComponent(item: ItemState): Mutable<ComponentState> | undefined { return catalystComponentImpl.call(this, item) }

  drawTrinketId(): TrinketId { return drawTrinketIdImpl.call(this) }

  catalystUse(item: Mutable<ItemState>): void { return catalystUseImpl.call(this, item) }

  upgradeTrinket(): void { return upgradeTrinketImpl.call(this) }

  brew(recipeId: string): void { return brewImpl.call(this, recipeId) }
  brewSeeds(seedTypeIds: readonly ContentId[]): void { return brewSeedsImpl.call(this, seedTypeIds) }
  openEnergizeSelector(): void { return openEnergizeSelectorImpl.call(this) }
  openEnergizeSelection(): void { return openEnergizeSelectionImpl.call(this) }
  resolveEnergizeSelection(command: GameCommand, request: SelectionRequest): void { return resolveEnergizeSelectionImpl.call(this, command, request) }

  variableBrewCandidates(recipe: AlchemyRecipe): Mutable<ItemState>[] { return variableBrewCandidatesImpl.call(this, recipe) }

  openVariableBrewSelection(recipe: AlchemyRecipe): void { return openVariableBrewSelectionImpl.call(this, recipe) }

  resolveVariableBrewSelection(
    c: { readonly type: string; readonly itemId?: ItemId },
    request: { readonly requestId: string },
  ): void { return resolveVariableBrewSelectionImpl.call(this, c, request) }

  openMaterialApplySelection(item: Mutable<ItemState>): void { return openMaterialApplySelectionImpl.call(this, item) }

  wandResinBonusOf(item: ItemState): number { return wandResinBonusOfImpl.call(this, item) }

  setWandResinBonus(item: Mutable<ItemState>, bonus: number): void { return setWandResinBonusImpl.call(this, item, bonus) }

  applyArcaneResin(source: Mutable<ItemState>, wand: Mutable<ItemState>): void { return applyArcaneResinImpl.call(this, source, wand) }

  applyLiquidMetal(source: Mutable<ItemState>, missile: Mutable<ItemState>): void { return applyLiquidMetalImpl.call(this, source, missile) }

  consumeMaterial(item: Mutable<ItemState>, quantity: number): void { return consumeMaterialImpl.call(this, item, quantity) }

  /** `Shopkeeper.interact()` talk option: opens the depth/class dialogue text. */
  /**
   * Ratmogrify slice: transform one visible non-boss enemy mob into a rat,
   * preserving its HP/HT and identity slot. Upstream also has charges, a
   * temporary TransmogRat restore and talent branches; these are not ported.
   */
  /** Cloak of Shadows stealth slice; Light Cloak allows casting from the pack. */
  cloakStealth(): void { return cloakStealthImpl.call(this) }
  ownedCloaks(): Array<{ item: Mutable<ItemState>; data: Mutable<ComponentState> }> { return ownedCloaksImpl.call(this) }
  finishCloakStealth(item: Mutable<ItemState>, data: Mutable<ComponentState>, reason: CloakStealthReason): void { return finishCloakStealthImpl.call(this, item, data, reason) }
  dispelCloakStealth(): void { return dispelCloakStealthImpl.call(this) }
  handleCloakEquipmentChange(item: ItemState, collect: boolean): void { return handleCloakEquipmentChangeImpl.call(this, item, collect) }
  allyWarp(cell: Cell): void { return allyWarpImpl.call(this, cell) }
  wallOfLight(cell: Cell): void { return wallOfLightImpl.call(this, cell) }
  hallowedGround(cell: Cell): void { return hallowedGroundImpl.call(this, cell) }
  bless(cell: Cell): void { return blessImpl.call(this, cell) }
  mnemonicPrayer(cell: Cell): void { return mnemonicPrayerImpl.call(this, cell) }
  holyLance(cell: Cell): void { return holyLanceImpl.call(this, cell) }
  auraOfProtection(): void { return auraOfProtectionImpl.call(this) }
  layOnHands(cell: Cell): void { return layOnHandsImpl.call(this, cell) }
  holyIntuition(): void { return holyIntuitionImpl.call(this) }
  cleanse(): void { return cleanseImpl.call(this) }
  sunray(cell: Cell): void { return sunrayImpl.call(this, cell) }
  holyTome(): Mutable<ItemState> | undefined { return holyTomeImpl.call(this) }
  shieldOfLight(cell: Cell): void { return shieldOfLightImpl.call(this, cell) }
  searingLight(): void { return searingLightImpl.call(this) }

  // -------------------------------------------------------------------------
  // Tier-1 cleric spells (`cleric-spells.ts` integration)
  // -------------------------------------------------------------------------

  requireCleric(): void { return requireClericImpl.call(this) }

  clericHero(): ClericHero { return clericHeroImpl.call(this) }

  actorById(id: number): Mutable<CharState> | undefined { return actorByIdImpl.call(this, id) }

  clericBuffOf(target: { readonly id: number }, typeId: string): Mutable<ActorState> | undefined { return clericBuffOfImpl.call(this, target, typeId) }

  clericBuffTurns(typeId: string): number | undefined { return clericBuffTurnsImpl.call(this, typeId) }

  clericBuffState(): ClericBuffState { return clericBuffStateImpl.call(this) }

  clericTome(): Mutable<ItemState> | undefined { return clericTomeImpl.call(this) }

  clericCastInput(): ClericSpellCastInput { return clericCastInputImpl.call(this) }

  clericTarget(actor: Mutable<CharState>): ClericTarget { return clericTargetImpl.call(this, actor) }

  clericCastError(reason: string | null): RuleError { return clericCastErrorImpl.call(this, reason) }

  guidingLight(cell: Cell): void { return guidingLightImpl.call(this, cell) }

  holyWeapon(): void { return holyWeaponImpl.call(this) }

  holyWard(): void { return holyWardImpl.call(this) }
  smite(cell: Cell): void { return smiteImpl.call(this, cell) }

  /** `Radiance.onCast`: Priest tier-3 Illuminated damage + paralysis. */
  radiance(): void { return radianceImpl.call(this) }

  divineSense(): void { return divineSenseImpl.call(this) }

  lifeLink(): void { return lifeLinkImpl.call(this) }

  beamingRay(cell: Cell): void { return beamingRayImpl.call(this, cell) }

  /** `Stasis` (tier-4 cleric talent): store the powered ally, or restore it. */
  stasis(): void { return stasisImpl.call(this) }

  poweredLifeLinkAlly(): Mutable<MobState> | undefined { return poweredLifeLinkAllyImpl.call(this) }

  /** The powered ally that also carries `LifeLinkSpellBuff`. */
  lifeLinkSpellAlly(): Mutable<MobState> | undefined { return lifeLinkSpellAllyImpl.call(this) }

  castClericSpellCommon(spell: ClericSpellCastId, chargeUse: number, allyId?: number | null): void { return castClericSpellCommonImpl.call(this, spell, chargeUse, allyId) }

  applyClericEffects(effects: readonly ClericEffect[]): void { return applyClericEffectsImpl.call(this, effects) }

  clericBuffCodec(buff: string): ContentId | null { return clericBuffCodecImpl.call(this, buff) }

  attachClericBuff(target: Mutable<CharState>, buff: string, mode: 'affect' | 'affect-add' | 'prolong', turns?: number, targetObjectId?: number): void { return attachClericBuffImpl.call(this, target, buff, mode, turns, targetObjectId) }
  ascendedForm(): void { return ascendedFormImpl.call(this) }
  judgement(): void { return judgementImpl.call(this) }
  divineIntervention(): void { return divineInterventionImpl.call(this) }
  flash(cell: Cell): void { return flashImpl.call(this, cell) }
  challenge(cell: Cell): void { return challengeImpl.call(this, cell) }
  spiritHawk(target?: Cell): void { return spiritHawkImpl.call(this, target) }
  deathMark(cell: Cell): void { return deathMarkImpl.call(this, cell) }
  warpBeacon(cell: Cell): void { return warpBeaconImpl.call(this, cell) }
  warpBeaconReturn(): void { return warpBeaconReturnImpl.call(this) }
  warpBeaconClear(): void { return warpBeaconClearImpl.call(this) }
  endure(): void { return endureImpl.call(this) }
  powerOfMany(cell?: Cell): void { return powerOfManyImpl.call(this, cell) }
  feint(cell: Cell): void { return feintImpl.call(this, cell) }
  spectralBlades(cell: Cell): void { return spectralBladesImpl.call(this, cell) }
  smokeBomb(cell: Cell): void { return smokeBombImpl.call(this, cell) }
  elementalBlast(_cell?: Cell): void { return elementalBlastImpl.call(this, _cell) }
  shockwave(cell: Cell): void { return shockwaveImpl.call(this, cell) }
  storeForm(form: 'body' | 'mind' | 'spirit'): void { return storeFormImpl.call(this, form) }
  applyStoredForm(form: 'body' | 'mind' | 'spirit', itemId: string): void { return applyStoredFormImpl.call(this, form, itemId) }
  trinity(form: 'body' | 'mind' | 'spirit', cell?: Cell): void { return trinityImpl.call(this, form, cell) }
  elementalStrike(cell: Cell): void { return elementalStrikeImpl.call(this, cell) }
  naturesPower(): void { return naturesPowerImpl.call(this) }
  snipersMark(): void { return snipersMarkImpl.call(this) }
  shadowClone(cell?: Cell): void { return shadowCloneImpl.call(this, cell) }
  wildMagic(cell: Cell): void { return wildMagicImpl.call(this, cell) }
  heroicLeap(cell: Cell): void { return heroicLeapImpl.call(this, cell) }
  ratmogrify(targetId: ActorId): void { return ratmogrifyImpl.call(this, targetId) }
  /* --------------------------- Sad Ghost quest --------------------------- */

  ghostQuestComponent(ghost: MobState): ComponentState | undefined { return ghostQuestComponentImpl.call(this, ghost) }

  readGhostQuestState(ghost: MobState): GhostQuestComponentState | null { return readGhostQuestStateImpl.call(this, ghost) }

  writeGhostQuestState(ghost: Mutable<MobState>, state: GhostQuestComponentState): void { return writeGhostQuestStateImpl.call(this, ghost, state) }

  ghostQuestInstance(ghost: MobState, saved: GhostQuestSave | undefined): GhostQuest { return ghostQuestInstanceImpl.call(this, ghost, saved) }

  talkToGhost(ghost: Mutable<MobState>): boolean { return talkToGhostImpl.call(this, ghost) }

  processGhostQuestKill(mob: MobState, component: ComponentState): void { return processGhostQuestKillImpl.call(this, mob, component) }

  claimGhostQuestReward(option: GhostQuestRewardOption): void { return claimGhostQuestRewardImpl.call(this, option) }

  removeGhostNpc(ghost: Mutable<MobState>): void { return removeGhostNpcImpl.call(this, ghost) }

  /* --------------------------- Wandmaker quest --------------------------- */

  wandmakerQuestComponent(map: MapState): ComponentState | undefined { return wandmakerQuestComponentImpl.call(this, map) }

  readWandmakerQuestState(map: MapState): WandmakerQuestSave | null { return readWandmakerQuestStateImpl.call(this, map) }

  writeWandmakerQuestState(map: MapState, quest: WandmakerQuestSave): void { return writeWandmakerQuestStateImpl.call(this, map, quest) }

  wandmakerQuestInstance(map: MapState, saved: WandmakerQuestSave): WandmakerQuest { return wandmakerQuestInstanceImpl.call(this, map, saved) }

  carriedWandmakerMaterial(type: WandmakerQuestType): Mutable<ItemState> | undefined { return carriedWandmakerMaterialImpl.call(this, type) }

  detachWandmakerMaterial(item: Mutable<ItemState>): ItemId { return detachWandmakerMaterialImpl.call(this, item) }

  talkToWandmaker(wandmaker: Mutable<MobState>): boolean { return talkToWandmakerImpl.call(this, wandmaker) }

  claimWandmakerQuestReward(slot: WandmakerRewardSlot): void { return claimWandmakerQuestRewardImpl.call(this, slot) }

  removeWandmakerNpc(wandmaker: Mutable<MobState>): void { return removeWandmakerNpcImpl.call(this, wandmaker) }

  /* --------------------------- Blacksmith quest --------------------------- */

  blacksmithQuestComponent(map: MapState): ComponentState | undefined { return blacksmithQuestComponentImpl.call(this, map) }

  readBlacksmithQuestState(map: MapState): BlacksmithQuestSave | null { return readBlacksmithQuestStateImpl.call(this, map) }

  writeBlacksmithQuestState(map: MapState, quest: BlacksmithQuestSave): void { return writeBlacksmithQuestStateImpl.call(this, map, quest) }

  blacksmithNpc(): Mutable<MobState> | undefined { return blacksmithNpcImpl.call(this) }

  blacksmithQuestInstance(map: MapState, saved: BlacksmithQuestSave): BlacksmithQuest { return blacksmithQuestInstanceImpl.call(this, map, saved) }

  blacksmithDefinition(item: ItemState): ItemDefinition | undefined { return blacksmithDefinitionImpl.call(this, item) }

  blacksmithUpgradeDefinition(item: ItemState): BlacksmithUpgradeDefinition { return blacksmithUpgradeDefinitionImpl.call(this, item) }

  blacksmithOwnedItems(): Mutable<ItemState>[] { return blacksmithOwnedItemsImpl.call(this) }

  carriedDarkGoldCount(): number { return carriedDarkGoldCountImpl.call(this) }

  carriedPickaxe(): Mutable<ItemState> | undefined { return carriedPickaxeImpl.call(this) }

  addBlacksmithItemToHero(item: Mutable<ItemState>, dropCell: number): Mutable<ItemState> { return addBlacksmithItemToHeroImpl.call(this, item, dropCell) }

  dropBlacksmithItem(item: Mutable<ItemState>, cell: number): void { return dropBlacksmithItemImpl.call(this, item, cell) }

  removeBlacksmithItem(item: Mutable<ItemState>): void { return removeBlacksmithItemImpl.call(this, item) }

  emitBlacksmithStaticGaps(npc: Mutable<MobState>): void { return emitBlacksmithStaticGapsImpl.call(this, npc) }

  talkToBlacksmith(blacksmith: Mutable<MobState>): boolean { return talkToBlacksmithImpl.call(this, blacksmith) }

  openBlacksmithMenu(blacksmith: Mutable<MobState>, quest: BlacksmithQuest): void { return openBlacksmithMenuImpl.call(this, blacksmith, quest) }

  openBlacksmithSmithRewards(blacksmith: Mutable<MobState>, quest: BlacksmithQuest): void { return openBlacksmithSmithRewardsImpl.call(this, blacksmith, quest) }

  completeBlacksmithQuest(blacksmith: Mutable<MobState> | null, map = this.map()): void { return completeBlacksmithQuestImpl.call(this, blacksmith, map) }

  resolveBlacksmithSelection(c: GameCommand, request: SelectionRequest): void { return resolveBlacksmithSelectionImpl.call(this, c, request) }

  blacksmithMiningAllowed(): boolean { return blacksmithMiningAllowedImpl.call(this) }

  mineMiningTerrain(cell: number): void { return mineMiningTerrainImpl.call(this, cell) }

  mineBlacksmithVein(cell: number): void { return mineBlacksmithVeinImpl.call(this, cell) }

  /* ------------------------------- Imp quest ------------------------------- */

  impQuestComponent(map: MapState): ComponentState | undefined { return impQuestComponentImpl.call(this, map) }

  readImpQuestState(map: MapState): ImpQuestSave | null { return readImpQuestStateImpl.call(this, map) }

  writeImpQuestState(map: MapState, quest: ImpQuestSave): void { return writeImpQuestStateImpl.call(this, map, quest) }

  findImpQuestAcrossLevels(): { readonly level: MapState; readonly quest: ImpQuestSave } | undefined { return findImpQuestAcrossLevelsImpl.call(this) }

  impNpc(): Mutable<MobState> | undefined { return impNpcImpl.call(this) }

  carriedDwarfTokens(): number { return carriedDwarfTokensImpl.call(this) }

  detachAllDwarfTokens(): void { return detachAllDwarfTokensImpl.call(this) }

  emitImpStaticGaps(imp: Mutable<MobState>): void { return emitImpStaticGapsImpl.call(this, imp) }

  impTokenRequirement(quest: ImpQuestSave): number { return impTokenRequirementImpl.call(this, quest) }

  impDialogueText(template: string): string { return impDialogueTextImpl.call(this, template) }

  talkToImp(imp: Mutable<MobState>): boolean { return talkToImpImpl.call(this, imp) }

  claimImpQuestReward(): void { return claimImpQuestRewardImpl.call(this) }

  removeImpNpc(imp: Mutable<MobState>): void { return removeImpNpcImpl.call(this, imp) }

  dropImpQuestToken(mob: Mutable<MobState>, suppressDrops: boolean): void { return dropImpQuestTokenImpl.call(this, mob, suppressDrops) }

  talk(): boolean { return talkImpl.call(this) }

  buy(cell: Cell): void { return buyImpl.call(this, cell) }

  shopContext(): ShopContext { return shopContextImpl.call(this) }

  sell(itemId: string, quantity?: number): void { return sellImpl.call(this, itemId, quantity) }

  buyback(itemId: string): void { return buybackImpl.call(this, itemId) }

  steal(cell: Cell): void { return stealImpl.call(this, cell) }

  restock(mob: Mutable<MobState>): number { return restockImpl.call(this, mob) }

  shopkeeperHarm(mob: Mutable<MobState>): void { return shopkeeperHarmImpl.call(this, mob) }

  openChest(cell: Cell): void { return openChestImpl.call(this, cell) }

  spawnHauntedWraith(cell: number): boolean { return spawnHauntedWraithImpl.call(this, cell) }
  depthKey(typeId: string): Mutable<ItemState> | undefined { return depthKeyImpl.call(this, typeId) }
  pickup(id: string): void { return pickupImpl.call(this, id) }
  consumeDew(quantity: number, force: boolean): boolean { return consumeDewImpl.call(this, quantity, force) }
  openFirstAmuletConfirmation(item: ItemState | undefined): boolean { return openFirstAmuletConfirmationImpl.call(this, item) }
  ringStrengthBonus(item: ItemState): number { return ringStrengthBonusImpl.call(this, item) }
  reconcileRingStrength(): void { return reconcileRingStrengthImpl.call(this) }
  equip(id: string, options: { readonly skipSealTransfer?: boolean } = {}): void { return equipImpl.call(this, id, options) }
  transferArmorSeal(oldArmor: Mutable<ItemState>, newArmor: Mutable<ItemState>): void { return transferArmorSealImpl.call(this, oldArmor, newArmor) }
  imbueWand(wandId: string): void { return imbueWandImpl.call(this, wandId) }
  monkAbility(ability: 'flurry' | 'focus' | 'dash' | 'dragon-kick' | 'meditate', cell?: Cell): void { return monkAbilityImpl.call(this, ability, cell) }
  monkEmpowered(): boolean { return monkEmpoweredOf(this.w.hero) }
  freerun(): void { return freerunImpl.call(this) }
  berserk(): void { return berserkImpl.call(this) }
  sealTransfer(): void { return sealTransferImpl.call(this) }
  sealDetach(): void { return sealDetachImpl.call(this) }
  sealAffix(): void { return sealAffixImpl.call(this) }
  classArmorTransfer(): void { return classArmorTransferImpl.call(this) }
  applyClassArmorTransfer(classArmorId: string, targetId: string): void { return applyClassArmorTransferImpl.call(this, classArmorId, targetId) }
  spiritRingLevel(effect: string): number { return spiritRingLevelImpl.call(this, effect) }
  artifactChargeMultiplier(): number { return artifactChargeMultiplierImpl.call(this) }

  armorChargeMultiplier(): number { return armorChargeMultiplierImpl.call(this) }
  artifactIsRecharging(): boolean { return artifactIsRechargingImpl.call(this) }

  gainWeaponCharge(hero: Mutable<HeroState>, amount: number): void { return gainWeaponChargeImpl.call(this, hero, amount) }

  weaponAbility(cell: Cell): void { return weaponAbilityImpl.call(this, cell) }
  equipSecondary(id: string): void { return equipSecondaryImpl.call(this, id) }

  swapWeapons(): void { return swapWeaponsImpl.call(this) }

  applyTwinUpgrades(hero: Mutable<HeroState>): void { return applyTwinUpgradesImpl.call(this, hero) }
  dropItem(itemId: ItemId): void { return dropItemImpl.call(this, itemId) }

  unequip(id: string): void { return unequipImpl.call(this, id) }
  equippedArmor(): Mutable<ItemState> | undefined { return equippedArmorImpl.call(this) }
  equippedClassArmor(): Mutable<ItemState> | undefined { return equippedClassArmorImpl.call(this) }
  ownedKingsCrown(): Mutable<ItemState> | undefined { return ownedKingsCrownImpl.call(this) }
  upgradeCrownArmor(crown: Mutable<ItemState>, armor: Mutable<ItemState>, ability: ArmorAbilityId): void { return upgradeCrownArmorImpl.call(this, crown, armor, ability) }
  subclassOptions(): SubclassId[] { return subclassOptionsImpl.call(this) }
  /**
   * Tengu's Mask grants a subclass choice. The choice is recorded in the hero
   * state; subclass talents/abilities are intentionally not implemented yet.
   */
  chalicePrickWarn(item: Mutable<ItemState>): void { return chalicePrickWarnImpl.call(this, item) }

  applyChalicePrick(item: Mutable<ItemState>, data: Mutable<ComponentState>): void { return applyChalicePrickImpl.call(this, item, data) }

  sandalsFeed(item: Mutable<ItemState>): void { return sandalsFeedImpl.call(this, item) }

  sandalsAbsorbSeed(sandals: Mutable<ItemState>, data: Mutable<ComponentState>, seedItem: Mutable<ItemState>): void { return sandalsAbsorbSeedImpl.call(this, sandals, data, seedItem) }

  sandalsRoot(item: Mutable<ItemState>, cell?: number): void { return sandalsRootImpl.call(this, item, cell) }

  artifactProc(target: Mutable<CharState>): void { return artifactProcImpl.call(this, target) }

  chainsCast(item: Mutable<ItemState>, cell?: number): void { return chainsCastImpl.call(this, item, cell) }

  chainEnemy(chain: BallisticaResult, item: Mutable<ItemState>, data: Mutable<ComponentState>, enemy: Mutable<CharState>): void { return chainEnemyImpl.call(this, chain, item, data, enemy) }

  chainLocation(chain: BallisticaResult, item: Mutable<ItemState>, data: Mutable<ComponentState>): void { return chainLocationImpl.call(this, chain, item, data) }

  toolkitUse(item: Mutable<ItemState>, action?: 'brew' | 'energize'): void { return toolkitUseImpl.call(this, item, action) }

  useItem(id: string, action?: UseItemAction, cell?: number): void { return useItemImpl.call(this, id, action, cell) }
  addRechargingTurns(turns: number): void { return addRechargingTurnsImpl.call(this, turns) }
  maybeRefundRunestone(typeId: ContentId): void { return maybeRefundRunestoneImpl.call(this, typeId) }

  augmentStoneOptions(item: ItemState): string[] { return augmentStoneOptionsImpl.call(this, item) }

  intuitionTypeKnown(typeId: string): boolean { return intuitionTypeKnownImpl.call(this, typeId) }

  intuitionGuessOptions(item: ItemState): string[] { return intuitionGuessOptionsImpl.call(this, item) }

  detectMagicOnItem(item: Mutable<ItemState>): void { return detectMagicOnItemImpl.call(this, item) }

  eat(id: string): void { return eatImpl.call(this, id) }

  blandfruitPotionType(item: ItemState): string | null { return blandfruitPotionTypeImpl.call(this, item) }

  frozenCarpaccioEffect(): void { return frozenCarpaccioEffectImpl.call(this) }

  phantomMeatEffect(): void { return phantomMeatEffectImpl.call(this) }

  supplyRationEffect(): void { return supplyRationEffectImpl.call(this) }

  applyFoodSatisfyEffect(typeId: string): void { return applyFoodSatisfyEffectImpl.call(this, typeId) }

  applyBlandfruitPotion(potion: string): void { return applyBlandfruitPotionImpl.call(this, potion) }

  applyOnFoodEaten(_foodVal: number, sourceIsHorn: boolean): void { return applyOnFoodEatenImpl.call(this, _foodVal, sourceIsHorn) }
  artifactRechargeFromMeal(
    artifact: Mutable<ItemState>,
    data: Mutable<ComponentState>,
    stats: NonNullable<ItemDefinition['artifact']>,
    turns: number,
  ): void { return artifactRechargeFromMealImpl.call(this, artifact, data, stats, turns) }
  onArtifactUsed(): void { return onArtifactUsedImpl.call(this) }
  hornEquipped(item: ItemState): boolean { return hornEquippedImpl.call(this, item) }
  wornHorn(): { item: Mutable<ItemState>; data: Mutable<ComponentState>; stats: NonNullable<ItemDefinition['artifact']> } | null { return wornHornImpl.call(this) }
  hornUse(item: Mutable<ItemState>, action?: HornAction): void { return hornUseImpl.call(this, item, action) }
  hornEat(horn: { item: Mutable<ItemState>; data: Mutable<ComponentState> }, snack: boolean, chargesOverride?: number): void { return hornEatImpl.call(this, horn, snack, chargesOverride) }
  hornOpenStore(item: Mutable<ItemState>): void { return hornOpenStoreImpl.call(this, item) }
  hornStoreFood(horn: { item: Mutable<ItemState>; data: Mutable<ComponentState> }, food: Mutable<ItemState>): void { return hornStoreFoodImpl.call(this, horn, food) }
  chargeHornOnExperience(amount: number): void { return chargeHornOnExperienceImpl.call(this, amount) }
  hornChargeMultiplier(): number { return hornChargeMultiplierImpl.call(this) }
  potionOfHealingEffect(target: Mutable<CharState>): void { return potionOfHealingEffectImpl.call(this, target) }

  satisfyHunger(amount: number): void { return satisfyHungerImpl.call(this, amount) }

  heroEarnExperience(amount: number): void { return heroEarnExperienceImpl.call(this, amount) }

  heroLevelUp(): void { return heroLevelUpImpl.call(this) }

  htBoostAmount(left: number, level: number): number { return htBoostAmountImpl.call(this, left, level) }

  htBoostBuff(): Mutable<ActorState> | undefined { return htBoostBuffImpl.call(this) }

  levelUpHTBoost(): void { return levelUpHTBoostImpl.call(this) }

  applyHTBoost(): void { return applyHTBoostImpl.call(this) }

  recomputeHeroHT(boostHP = false): void { return recomputeHeroHTImpl.call(this, boostHP) }

  applyArcaneArmor(target: Mutable<CharState>): void { return applyArcaneArmorImpl.call(this, target) }

  rollUnstablePotion(mode: 'drink' | 'shatter'): ContentId { return rollUnstablePotionImpl.call(this, mode) }

  applyUnstablePotionToHero(typeId: ContentId): void { return applyUnstablePotionToHeroImpl.call(this, typeId) }

  drinkBrew(item: Mutable<ItemState>, stats: NonNullable<ItemDefinition['brew']>): void { return drinkBrewImpl.call(this, item, stats) }

  drinkElixir(item: Mutable<ItemState>, stats: NonNullable<ItemDefinition['elixir']>): void { return drinkElixirImpl.call(this, item, stats) }

  throwBrew(item: Mutable<ItemState>, cell: Cell): void { return throwBrewImpl.call(this, item, cell) }

  throwElixir(item: Mutable<ItemState>, cell: Cell): void { return throwElixirImpl.call(this, item, cell) }

  drink(id: string, cell?: Cell): void { return drinkImpl.call(this, id, cell) }
  masteryCandidates(): readonly ItemId[] { return masteryCandidatesImpl.call(this) }

  applyMastery(item: Mutable<ItemState>): void { return applyMasteryImpl.call(this, item) }

  dragonsBreath(cell: number): void { return dragonsBreathImpl.call(this, cell) }

  fireVolumeAt(cell: number): number { return fireVolumeAtImpl.call(this, cell) }

  identifyType(item: Mutable<ItemState>): void { return identifyTypeImpl.call(this, item) }
  /* ---------------------------- Spell items ---------------------------- */

  useSpell(item: Mutable<ItemState>, action: 'cast' | 'imbue' | undefined, cell?: number): void { return useSpellImpl.call(this, item, action, cell) }

  spellProjectile(cell: Cell): BallisticaResult { return spellProjectileImpl.call(this, cell) }

  carriedItems(): Mutable<ItemState>[] { return carriedItemsImpl.call(this) }

  openSpellSelection(spell: Mutable<ItemState>, candidates: string[], action: string): void { return openSpellSelectionImpl.call(this, spell, candidates, action) }

  heroComponentOf(typeId: ContentId): Mutable<ComponentState> | undefined { return heroComponentOfImpl.call(this, typeId) }

  setHeroComponent(typeId: ContentId, data: JsonObject): void { return setHeroComponentImpl.call(this, typeId, data) }

  clearHeroComponent(typeId: ContentId): void { return clearHeroComponentImpl.call(this, typeId) }

  alchemizeCandidates(): string[] { return alchemizeCandidatesImpl.call(this) }

  alchemizeOptions(target: Mutable<ItemState>): string[] { return alchemizeOptionsImpl.call(this, target) }

  shopCanSell(item: Mutable<ItemState>, definition: ItemDefinition): boolean { return shopCanSellImpl.call(this, item, definition) }

  itemSaleValue(item: Mutable<ItemState>, definition: ItemDefinition): number { return itemSaleValueImpl.call(this, item, definition) }

  itemEnergyValue(item: Mutable<ItemState>, definition: ItemDefinition): number { return itemEnergyValueImpl.call(this, item, definition) }

  curseInfusionUsable(item: Mutable<ItemState>, definition: ItemDefinition): boolean { return curseInfusionUsableImpl.call(this, item, definition) }

  curseInfusionCandidates(): string[] { return curseInfusionCandidatesImpl.call(this) }

  magicalInfusionUsable(definition: ItemDefinition): boolean { return magicalInfusionUsableImpl.call(this, definition) }

  magicalInfusionCandidates(): string[] { return magicalInfusionCandidatesImpl.call(this) }

  recycleUsable(definition: ItemDefinition, typeId: string): boolean { return recycleUsableImpl.call(this, definition, typeId) }

  recycleCandidates(): string[] { return recycleCandidatesImpl.call(this) }

  recycleReplacement(item: Mutable<ItemState>, definition: ItemDefinition): ContentId { return recycleReplacementImpl.call(this, item, definition) }

  spellItemSelected(spell: Mutable<ItemState>, target: Mutable<ItemState>): void { return spellItemSelectedImpl.call(this, spell, target) }

  applyCurseInfusion(spell: Mutable<ItemState>, target: Mutable<ItemState>): void { return applyCurseInfusionImpl.call(this, spell, target) }

  applyMagicalInfusion(spell: Mutable<ItemState>, target: Mutable<ItemState>): void { return applyMagicalInfusionImpl.call(this, spell, target) }

  applyRecycle(spell: Mutable<ItemState>, target: Mutable<ItemState>): void { return applyRecycleImpl.call(this, spell, target) }

  applyAlchemize(spell: Mutable<ItemState>, target: Mutable<ItemState>, option: string): void { return applyAlchemizeImpl.call(this, spell, target, option) }

  summonImbueCandidates(): string[] { return summonImbueCandidatesImpl.call(this) }

  imbueSummonElemental(spell: Mutable<ItemState>, target: Mutable<ItemState>): void { return imbueSummonElementalImpl.call(this, spell, target) }

  summonClassOf(spell: Mutable<ItemState>): SummonClass { return summonClassOfImpl.call(this, spell) }

  castSummonElemental(spell: Mutable<ItemState>): void { return castSummonElementalImpl.call(this, spell) }

  castBeaconOfReturning(spell: Mutable<ItemState>): void { return castBeaconOfReturningImpl.call(this, spell) }

  setReturnBeacon(): void { return setReturnBeaconImpl.call(this) }

  returnWithBeacon(spell: Mutable<ItemState>): void { return returnWithBeaconImpl.call(this, spell) }

  castUnstableSpell(spell: Mutable<ItemState>): void { return castUnstableSpellImpl.call(this, spell) }

  castWildEnergy(spell: Mutable<ItemState>, cell: Cell): void { return castWildEnergyImpl.call(this, spell, cell) }

  castPhaseShift(spell: Mutable<ItemState>, collision: Cell): void { return castPhaseShiftImpl.call(this, spell, collision) }

  castReclaimTrap(spell: Mutable<ItemState>, collision: Cell): void { return castReclaimTrapImpl.call(this, spell, collision) }

  castTelekineticGrab(spell: Mutable<ItemState>, bolt: BallisticaResult): void { return castTelekineticGrabImpl.call(this, spell, bolt) }

  pickupDelayOf(id: string): number { return pickupDelayOfImpl.call(this, id) }

  randomDestination(_actor: Mutable<CharState>): number { return randomDestinationImpl.call(this, _actor) }

  spellTeleportToLocation(actor: Mutable<CharState>, pos: Cell): boolean { return spellTeleportToLocationImpl.call(this, actor, pos) }

  extendArtifactRecharge(amount: number): void { return extendArtifactRechargeImpl.call(this, amount) }

  curseInfusionBonusOf(item: Mutable<ItemState>): boolean { return curseInfusionBonusOfImpl.call(this, item) }

  setCurseInfusionBonus(item: Mutable<ItemState>): void { return setCurseInfusionBonusImpl.call(this, item) }

  wandMaxCharges(item: Mutable<ItemState>, definition: ItemDefinition): number { return wandMaxChargesImpl.call(this, item, definition) }

  /**
   * `Torch.execute(AC_LIGHT)`: spend TIME_TO_LIGHT, detach one torch, attach a
   * `Light` FlavourBuff for its 250-turn duration (hero viewDistance becomes
   * max(6, Level.viewDistance) until it detaches).
   */
  lightTorch(item: Mutable<ItemState>): void {
    const hero = this.w.hero
    this.detachOneCarried(item)
    this.affectLight(250)
    this.spend(hero, 1)
    this.emit('item', hero, null, { action: 'torch-light', itemId: item.id, typeId: item.typeId, turns: 250 }, hero.pos, hero.pos)
  }

  affectLight(turns: number, targetId?: number): void { return affectLightImpl.call(this, turns, targetId) }

  prolongLight(turns: number, targetId?: number): void { return prolongLightImpl.call(this, turns, targetId) }

  /** `Item.detach(backpack)`: one unit leaves the stack (or the whole item). */
  detachOneCarried(item: Mutable<ItemState>): void {
    if (item.quantity > 1) { item.quantity -= 1; return }
    this.detachWholeCarried(item)
  }

  detachWholeCarried(item: Mutable<ItemState>): void {
    if (item.location.kind === 'equipped') this.w.hero.equipment[item.location.slot] = null
    const containerId = item.location.kind === 'inventory' ? item.location.containerId : null
    this.w.items = this.w.items.filter(entry => entry.id !== item.id)
    this.w.hero.inventory = this.w.hero.inventory.filter(id => id !== item.id)
    if (containerId !== null) this.refillBag(containerId)
  }

  /** `Dread.recover()`/`Terror.recover()`: five turns shorter per hit. */

  /** `Mob.remove(Terror/Dread)`: HUNTING when an enemy was seen, else WANDERING. */
  restoreFearState(mob: Mutable<MobState>): void {
    if (mob.ai !== 'fleeing') return
    mob.ai = mob.enemySeen ? 'hunting' : 'wandering'
    if (mob.ai === 'wandering') mob.target = null
  }

  chargeEquippedArtifact(amount: number): void { return chargeEquippedArtifactImpl.call(this, amount) }

  /* ---------------------- Exotic scroll helpers ------------------------ */

  /** `Scroll.execute` consume/spend/dispel shared by effect-only scrolls. */

  /** `Scroll.identify()` at the end of an exotic scroll's `doRead`. */

  /** `exoToReg`/`regToExo`: one rune table per base scroll class. */
  markTypeKnown(typeId: string): void {
    const family = scrollFamily(typeId)
    const ids = family.length > 0 ? family : [typeId]
    // The handler stores base scroll classes only; exotic ids resolve through
    // `exoToReg`, so they never grow a separate rune-pool entry.
    const stored = family.length > 0 ? family[0]! : typeId
    const knowledge = this.w.systems.find(component => component.typeId === 'content:item-knowledge')
    if (knowledge && Array.isArray(knowledge.data.knownTypeIds)) {
      const known = knowledge.data.knownTypeIds as string[]
      if (!known.includes(stored)) known.push(stored)
    }
    for (const entry of this.w.items) if (ids.includes(entry.typeId)) (entry as Mutable<ItemState>).identified = true
  }

  /** Ring/potion/scroll class knowledge used by Scroll of Divination pools. */
  typeIsKnown(typeId: string): boolean {
    const knowledge = this.w.systems.find(component => component.typeId === 'content:item-knowledge')
    const known = knowledge && Array.isArray(knowledge.data.knownTypeIds) ? knowledge.data.knownTypeIds as readonly string[] : []
    if (known.includes(typeId)) return true
    return this.w.items.some(entry => entry.typeId === typeId && entry.identified)
  }

  mobProperties(mob: { readonly typeId: ContentId }): readonly string[] {
    const definition = this.dep.definitions.get(mob.typeId) as (MobDefinition & { readonly properties?: readonly string[] }) | undefined
    return definition?.properties ?? []
  }

  /** First active buff actor of `typeId` attached to `target.id`, or a new one. */
  ensureBuffActor(
    target: Mutable<CharState>,
    typeId: ContentId,
    component: ComponentState,
    priority = -30,
  ): Mutable<ActorState> {
    const existing = this.w.actors.find(entry => entry.active && entry.typeId === typeId && entry.components[0]?.data.targetId === target.id)
    if (existing) return existing as Mutable<ActorState>
    const id = this.w.scheduler.nextActorId++
    const buff: Mutable<ActorState> = {
      id, typeId, kind: 'buff', levelId: target.levelId, time: this.w.scheduler.now, priority, active: true,
      components: [clone(component) as Mutable<ComponentState>],
    }
    this.w.actors.push(buff)
    target.buffIds.push(id)
    this.w.scheduler.actorOrder.push(id)
    this.emit('buff', target, null, { action: 'attach', typeId })
    return buff
  }

  /**
   * `ScrollOfChallenge.ChallengeArena.setup`: visible-cell radius from the
   * hero's shadow-cast, passable distance map, then reset `left = 100`.
   * Re-reading keeps previously added arena cells (`arenaPositions` is only
   * appended to upstream).
   */

  /** `ScrollOfDread`: Dread wins over Terror and does not reset its timer. */

  /** `Buff.affect(mob, Terror.class, 20f).object = hero.id`. */

  artifactRechargeState(): { readonly targetId: ActorId; readonly left: number; readonly ignoreHornOfPlenty: boolean } | null { return artifactRechargeStateImpl.call(this) }

  foresightScan(): void { return foresightScanImpl.call(this) }

  grantAllyLoot(mob: Mutable<MobState>, wasEnemy?: boolean): void { return grantAllyLootImpl.call(this, mob, wasEnemy) }

  /* ------------------- Scroll of Metamorphosis choices ------------------ */

  metamorphTalentTier(talent: string): 1 | 2 | 3 | null { return metamorphTalentTierImpl.call(this, talent) }

  metamorphReplaceCandidates(replacing: string, tier: 1 | 2 | 3): string[] { return metamorphReplaceCandidatesImpl.call(this, replacing, tier) }

  resolveMetamorphSelection(request: {
    readonly kind: 'talent'; readonly requestId: string; readonly sourceItemId?: string; readonly stage: 'choose' | 'replace'
    readonly identifiedByUse: boolean; readonly consumeSource?: boolean; readonly tier?: 1 | 2 | 3; readonly replacing?: string; readonly candidates: readonly string[]
  }, c: GameCommand): void { return resolveMetamorphSelectionImpl.call(this, request, c) }

  /* ---------------------- Prismatic guard allies ------------------------ */

  spawnPrismaticImage(currentHp: number, maxHp: number, powerOfManyTurns = 0): Mutable<MobState> | null { return spawnPrismaticImageImpl.call(this, currentHp, maxHp, powerOfManyTurns) }

  closestVisibleEnemy(hero: Mutable<HeroState>): Mutable<MobState> | null { return closestVisibleEnemyImpl.call(this, hero) }

  reGuardPrismaticImage(mob: Mutable<MobState>): void { return reGuardPrismaticImageImpl.call(this, mob) }

  prismaticImageTurn(mob: Mutable<MobState>): void { return prismaticImageTurnImpl.call(this, mob) }

  /* --------------------------- Ally AI hooks --------------------------- */

  charmedByHero(mob: { readonly id: number }): boolean { return charmedByHeroImpl.call(this, mob) }

  alliedMobTurn(mob: Mutable<MobState>): void { return alliedMobTurnImpl.call(this, mob) }

  candidates(scrollType: ContentId): string[] { return candidatesImpl.call(this, scrollType) }
  isTransmutable(item: ItemState): boolean { return isTransmutableImpl.call(this, item) }
  transmuteTarget(source: ItemState): ItemDefinition | null { return transmuteTargetImpl.call(this, source) }
  selection(c: GameCommand): void { return selectionImpl.call(this, c) }
  uniqueMiningOwner(depth: number): { map: Mutable<MapState>; quest: BlacksmithQuestSave } { return uniqueMiningOwnerImpl.call(this, depth) }

  activateMiningTransition(id: string, kind: 'entry' | 'exit', accepted = false, ownerId?: string): void { return activateMiningTransitionImpl.call(this, id, kind, accepted, ownerId) }

  heroLevitatesWithinDelay(): boolean { return heroLevitatesWithinDelayImpl.call(this) }

  openChasmJump(cell: number): void { return openChasmJumpImpl.call(this, cell) }

  resolveChasmJump(c: GameCommand, request: ConfirmationSelectionRequest): void { return resolveChasmJumpImpl.call(this, c, request) }

  resolveMiningTransition(c: GameCommand, request: ConfirmationSelectionRequest): void { return resolveMiningTransitionImpl.call(this, c, request) }

  descend(id: string): void { return descendImpl.call(this, id) }
  ascend(id: string): void { return ascendImpl.call(this, id) }
  /** Last source that damaged the hero; `Dungeon.fail` uses it as the ranking cause. */
  lastHeroDamageCause: string | null = null
  /** `Badges.validateDeathFromFriendlyMagic/EnemyMagic` for that same hit. */
  lastHeroDamageMagic: 'friendly' | 'enemy' | 'falling' | null = null

  /** `regenerate` replaces the current floor instead of switching to a stored one (`Dungeon.newLevel` for locked-floor resurrection). */
  changeFloor(depth: Depth, cell: number | null, branch: 0 | 1 = 0, destinationType?: import('./contracts').LevelTransitionType | null, falling?: boolean, regenerate?: boolean): void { return changeFloorImpl.call(this, depth, cell, branch, destinationType, falling, regenerate) }
  spawnItem(typeId: ContentId, cell: number, quantity: number, mutate?: (item: Mutable<ItemState>) => void): void { return spawnItemImpl.call(this, typeId, cell, quantity, mutate) }
  giveItem(typeId: ContentId, quantity = 1, level = 0, charges?: number, cursed = false, depth?: number): void { return giveItemImpl.call(this, typeId, quantity, level, charges, cursed, depth) }

  developer(c: GameCommand): void { return developerImpl.call(this, c) }
  artifactChargeCap(stats: NonNullable<ItemDefinition['artifact']>, level: number): number { return artifactChargeCapImpl.call(this, stats, level) }

  artifactInitialCharge(stats: NonNullable<ItemDefinition['artifact']>, level: number): number { return artifactInitialChargeImpl.call(this, stats, level) }

  equippedHourglass(): EquippedHourglass | null { return equippedHourglassImpl.call(this) }

  timeFreezeActive(): boolean { return timeFreezeActiveImpl.call(this) }

  hourglassStasisActive(): boolean { return hourglassStasisActiveImpl.call(this) }

  processHourglassTime(time: number): void { return processHourglassTimeImpl.call(this, time) }

  detachHourglassActive(reason: 'deactivate' | 'attack' | 'dispel' | 'unequip' | 'exhausted' | 'stasis-end'): void { return detachHourglassActiveImpl.call(this, reason) }

  disarmHourglassPresses(): void { return disarmHourglassPressesImpl.call(this) }

  triggerHourglassPresses(presses: readonly number[]): void { return triggerHourglassPressesImpl.call(this, presses) }

  addHourglassPress(cell: number): void { return addHourglassPressImpl.call(this, cell) }

  tickHourglassStasis(): void { return tickHourglassStasisImpl.call(this) }

  tickHourglassRecharge(): void { return tickHourglassRechargeImpl.call(this) }

  tickBeaconRecharge(): void { return tickBeaconRechargeImpl.call(this) }

  tickSkeletonKeyRecharge(): void { return tickSkeletonKeyRechargeImpl.call(this) }

  tickMissingArtifacts(): void { return tickMissingArtifactsImpl.call(this) }

  /* ---------------------- Missing artifact batch (three) ----------------- */
  artifactLog(action: string, messageKey: string, extra: JsonObject = {}): void { return artifactLogImpl.call(this, action, messageKey, extra) }

  dispelHeroForArtifact(): void { return dispelHeroForArtifactImpl.call(this) }

  hourglassUse(item: Mutable<ItemState>, _action: 'activate' | undefined): void { return hourglassUseImpl.call(this, item, _action) }

  resolveHourglassChoice(option: string): void { return resolveHourglassChoiceImpl.call(this, option) }

  startHourglassStasis(state: EquippedHourglass): void { return startHourglassStasisImpl.call(this, state) }

  startHourglassFreeze(state: EquippedHourglass): void { return startHourglassFreezeImpl.call(this, state) }

  collectHourglassSandbag(heap: Mutable<MapState['heaps'][number]>, item: ItemState): boolean { return collectHourglassSandbagImpl.call(this, heap, item) }

  handleHourglassEquipmentChange(item: ItemState): void { return handleHourglassEquipmentChangeImpl.call(this, item) }

  artifactBossLevel(): boolean { return artifactBossLevelImpl.call(this) }

  artifactScalingDepth(): number { return artifactScalingDepthImpl.call(this) }

  artifactInterfloorAllowed(): boolean { return artifactInterfloorAllowedImpl.call(this) }

  beaconTravelBlocked(): boolean { return beaconTravelBlockedImpl.call(this) }

  beaconUse(item: Mutable<ItemState>, action: 'zap' | 'set' | 'return' | undefined, cell?: number): void { return beaconUseImpl.call(this, item, action, cell) }

  beaconSet(item: Mutable<ItemState>): void { return beaconSetImpl.call(this, item) }

  beaconReturn(item: Mutable<ItemState>): void { return beaconReturnImpl.call(this, item) }

  beaconZap(item: Mutable<ItemState>, cell: number | undefined): void { return beaconZapImpl.call(this, item, cell) }

  beaconTeleportTarget(target: Mutable<CharState>): void { return beaconTeleportTargetImpl.call(this, target) }

  beaconRandomRespawnCell(actor: Mutable<CharState>): number { return beaconRandomRespawnCellImpl.call(this, actor) }

  ballisticaWorld() { return ballisticaWorldImpl.call(this) }

  skeletonKeyUse(item: Mutable<ItemState>, _action: 'insert' | undefined, cell?: number): void { return skeletonKeyUseImpl.call(this, item, _action, cell) }

  skeletonKeyAdjacent(key: { item: Mutable<ItemState>; data: Mutable<ComponentState>; stats: NonNullable<ItemDefinition['artifact']> }, cell: number): void { return skeletonKeyAdjacentImpl.call(this, key, cell) }

  skeletonKeyGainExp(key: { item: Mutable<ItemState>; data: Mutable<ComponentState>; stats: NonNullable<ItemDefinition['artifact']> }, xpGain: number): void { return skeletonKeyGainExpImpl.call(this, key, xpGain) }

  skeletonKeyWall(key: { item: Mutable<ItemState>; data: Mutable<ComponentState>; stats: NonNullable<ItemDefinition['artifact']> }, cell: number): void { return skeletonKeyWallImpl.call(this, key, cell) }
  tickKeyWalls(): void { return tickKeyWallsImpl.call(this) }

  skeletonKeyScatterHeap(cell: number): void { return skeletonKeyScatterHeapImpl.call(this, cell) }

  public absorbRockArmor(damage: number): number { return absorbRockArmorImpl.call(this, damage) }
  public activatePylons(dm: Mutable<MobState>): void { return activatePylonsImpl.call(this, dm) }
  public attachRiposteTracker(enemyId: number): void { return attachRiposteTrackerImpl.call(this, enemyId) }
  public barkskinLevel(target: CharState): number { return barkskinLevelImpl.call(this, target) }
  public beginTenguPause(): void { return beginTenguPauseImpl.call(this) }
  public collapseCrystalGuardian(target: Mutable<CharState>): void { return collapseCrystalGuardianImpl.call(this, target) }
  public crossbowChargedMeleeProc(attacker: Mutable<CharState>, defender: Mutable<CharState>): void { return crossbowChargedMeleeProcImpl.call(this, attacker, defender) }
  public damageBase(target: Mutable<CharState>, amount: number, source: CharState | null, physical = false, options: { readonly skipVulnerable?: boolean; readonly skipWandEmpower?: boolean; readonly skipLifelink?: boolean; readonly sourceBuff?: string } = {}): void { return damageBaseImpl.call(this, target, amount, source, physical, options) }
  public detachFrost(target: Mutable<CharState>): void { return detachFrostImpl.call(this, target) }
  public dwarfKingPostDamage(king: Mutable<MobState>, previousHp: number): void { return dwarfKingPostDamageImpl.call(this, king, previousHp) }
  public finishTenguFight(): void { return finishTenguFightImpl.call(this) }
  public gainArtifactExp(item: Mutable<ItemState>, data: Mutable<ComponentState>, stats: NonNullable<ItemDefinition['artifact']>, amount: number, threshold: (level: number) => number): void { return gainArtifactExpImpl.call(this, item, data, stats, amount, threshold) }
  public gnollGeomancerInvulnerable(mob: MobState, pickaxe = false): boolean { return gnollGeomancerInvulnerableImpl.call(this, mob, pickaxe) }
  public lifeLinkSplit(target: Mutable<CharState>, amount: number): number { return lifeLinkSplitImpl.call(this, target, amount) }
  public mimicSteal(mimic: Mutable<MobState>): void { return mimicStealImpl.call(this, mimic) }
  public recoverFear(mob: Mutable<MobState>): void { return recoverFearImpl.call(this, mob) }
  public resolveParryDefense(attacker: Mutable<CharState>, riposte: boolean): void { return resolveParryDefenseImpl.call(this, attacker, riposte) }
  public shockArc(attacker: Mutable<CharState>, defender: Mutable<CharState>, damage: number): void { return shockArcImpl.call(this, attacker, defender, damage) }
  public tenguArenaJump(tengu: Mutable<MobState>): void { return tenguArenaJumpImpl.call(this, tengu) }
  public tenguPhaseOneJump(tengu: Mutable<MobState>): void { return tenguPhaseOneJumpImpl.call(this, tengu) }
  public thiefSteal(thief: Mutable<MobState>): void { return thiefStealImpl.call(this, thief) }
  public wandStaffOnHit(attacker: CharState, defender: CharState, damage: number, procMultiplier: number): void { return wandStaffOnHitImpl.call(this, attacker, defender, damage, procMultiplier) }
  public yogCellFor(levelId: LevelId | null): number { return yogCellForImpl.call(this, levelId) }
  public yogFistNearYog(fist: MobState): boolean { return yogFistNearYogImpl.call(this, fist) }
  public yogFistPostDamage(fist: Mutable<MobState>, previousHp: number): void { return yogFistPostDamageImpl.call(this, fist, previousHp) }
  public yogPostDamage(yog: Mutable<MobState>, previousHp: number): void { return yogPostDamageImpl.call(this, yog, previousHp) }
  public cleanTenguCell(): void { return cleanTenguCellImpl.call(this) }
  public dropStoredPrisonItems(): void { return dropStoredPrisonItemsImpl.call(this) }
  public livingEarthStaffOnHit(staff: ItemState, procMultiplier: number, damage: number): void { return livingEarthStaffOnHitImpl.call(this, staff, procMultiplier, damage) }
  public magicMissileStaffOnHit(item: ItemState, procMultiplier: number): void { return magicMissileStaffOnHitImpl.call(this, item, procMultiplier) }
  public placeTenguDartTraps(fill: number): void { return placeTenguDartTrapsImpl.call(this, fill) }
  public seedPylonEnergy(pylon: MobState): void { return seedPylonEnergyImpl.call(this, pylon) }
  public transfusionStaffOnHit(staff: ItemState, defender: CharState, procMultiplier: number): void { return transfusionStaffOnHitImpl.call(this, staff, defender, procMultiplier) }
  public wardingStaffOnHit(staff: ItemState, procMultiplier: number): void { return wardingStaffOnHitImpl.call(this, staff, procMultiplier) }
  public yogAddFist(typeId: ContentId): void { return yogAddFistImpl.call(this, typeId) }
  public potionSplash(cell: number): void { return potionSplashImpl.call(this, cell) }
  public freezingAffect(target: Mutable<CharState>): void { return freezingAffectImpl.call(this, target) }
  public freezeCell(cell: Cell): void { return freezeCellAtImpl.call(this, cell) }
  public startScrollRead(item: Mutable<ItemState>): boolean { return startScrollReadImpl.call(this, item) }
  public finishScrollRead(item: Mutable<ItemState>, unknown: boolean): void { return finishScrollReadImpl.call(this, item, unknown) }
  public attachChallengeArena(): void { return attachChallengeArenaImpl.call(this) }
  public attachDread(mob: Mutable<MobState>): boolean { return attachDreadImpl.call(this, mob) }
  public attachTerror(mob: Mutable<MobState>): boolean { return attachTerrorImpl.call(this, mob) }
  public attachDoom(target: Mutable<CharState>): void { return attachDoomImpl.call(this, target) }
  public attachMagicImmunity(): void { return attachMagicImmunityImpl.call(this) }
  public metamorphChooseCandidates(): string[] { return metamorphChooseCandidatesImpl.call(this) }
  public clearFireCell(cell: number): void { return clearFireCellImpl.call(this, cell) }

  // Module-backed proc entry points (bodies live in enchant-procs.ts).
  public crystalProc(defender: CharState, strikeDamage: number): void { return crystalProcEngineImpl.call(this, defender, strikeDamage) }
  public corruptDefender(defender: Mutable<MobState>): Mutable<MobState> | null { return corruptDefenderEngineImpl.call(this, defender) }
  public bloomingProc(attacker: CharState, defender: CharState): void { return bloomingProcEngineImpl.call(this, attacker, defender) }
  public vampiricProc(attacker: CharState, defender: CharState, damage: number, multiplier: number): void { return vampiricProcEngineImpl.call(this, attacker, defender, damage, multiplier) }
  public applyKineticAfterDamage(attacker: CharState, defender: CharState, bonusUsed: number, hpBefore: number, strikeDamage: number): void { return applyKineticAfterDamageEngineImpl.call(this, attacker, defender, bonusUsed, hpBefore, strikeDamage) }
  public kineticStoredBonus(attacker: CharState): number { return kineticStoredBonusEngineImpl.call(this, attacker) }

  public isMagicDamageSource(source: CharState | null, effect?: string): boolean { return isMagicDamageSourceImpl.call(this, source, effect) }
}/**
 * `Level.openSpace` recomputed from the current `solid` flags (the field is not
 * stored in MapState). A cell is open when it is not solid and has an open
 * corner with both adjacent orthogonal cells open. Used by
 * `WandOfBlastWave.throwChar` for LARGE characters.
 */
