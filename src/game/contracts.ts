/** Pure data/API contract; no gameplay implementation. Keep this layer free of UI/browser dependencies.
 * Field/behavior references are documented there; Web protocol is project-specific.
 */
import type { ChampionType } from './challenges'

export const UPSTREAM_COMMIT = '57a4e06a4caf162446d1c28caa7983f0493fecf0' as const
export const CONTRACT_VERSION = 1 as const
export const SAVE_FORMAT = 'shattered-web:playable' as const
export const REPLAY_FORMAT = 'shattered-web:replay' as const
export type JsonValue = null | boolean | number | string | readonly JsonValue[] | { readonly [key: string]: JsonValue }
export type JsonObject = { readonly [key: string]: JsonValue }
export type Mutable<T> = T extends readonly unknown[]
  ? Mutable<T[number]>[]
  : T extends object
    ? { -readonly [K in keyof T]: Mutable<T[K]> }
    : T

export type ContentId = `${string}:${string}`
export type ActorId = number
export type ItemId = string
/**
 * `QuickSlot.isPlaceholder` entry: the quantity-0 virtual copy of a used-up
 * stackable item. It keeps the content type (for the icon/name and
 * `replacePlaceholder`) but has no live item id.
 */
export interface QuickslotPlaceholder { readonly placeholder: ContentId }
/** One `QuickSlot` entry: a real hero item, a used-up placeholder, or empty (null). */
export type QuickslotEntry = ItemId | QuickslotPlaceholder
export type LevelId = string
export type Cell = number
/** Canonical signed decimal Java long, never a JS number. */
export type Seed = string
export type Depth = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22 | 23 | 24 | 25 | 26
export type EquipmentSlot = 'weapon' | 'second-weapon' | 'armor' | 'artifact' | 'misc' | 'ring'
export type ImplementationStatus = 'unimplemented' | 'ported' | 'validated'
export interface ContentDefinition {
  readonly id: ContentId
  readonly kind: 'hero' | 'mob' | 'item' | 'buff' | 'level' | 'terrain' | 'environment'
  readonly status: ImplementationStatus
  readonly sourcePaths: readonly string[]
  readonly validation: readonly string[]
}
/** Versioned codec payload for a registered concrete upstream subtype, not arbitrary state. */
export interface ComponentState {
  readonly typeId: ContentId
  readonly version: number
  readonly data: JsonObject
}
export interface ActorState {
  readonly id: ActorId
  readonly typeId: ContentId
  readonly kind: 'hero' | 'mob' | 'buff' | 'blob' | 'respawner' | 'other'
  readonly levelId: LevelId | null
  readonly time: number
  readonly priority: number
  readonly active: boolean
  readonly components: readonly ComponentState[]
}
/** MiningLevel normal CRYSTAL/GNOLL only; rooms retain RegularLevel shuffle order. */
export interface MiningRespawnerData {
  ownerLevelId: LevelId
  quest: 'crystal' | 'gnoll'
  initialized: boolean
  rooms: { type: string; left: number; top: number; right: number; bottom: number }[]
}
export interface CharState extends ActorState {
  readonly kind: 'hero' | 'mob'
  readonly pos: Cell
  readonly previousPos: Cell
  readonly hp: number
  readonly ht: number
  readonly shielding: number
  /** `Invulnerability`: damage is ignored until this scheduler time. */
  readonly invulnerableUntil?: number
  readonly alignment: 'ally' | 'neutral' | 'enemy'
  readonly buffIds: readonly ActorId[]
  readonly fieldOfView: readonly boolean[]
  readonly flying: boolean
  readonly rooted: boolean
  readonly paralysed: number
  readonly rootedTurns?: number
  readonly invisible: number
  /** PotionOfCleansing.Cleanse remaining negative-buff immunity turns. */
  readonly cleanseTurns?: number
}
export type HeroClass = 'warrior' | 'duelist' | 'mage' | 'rogue' | 'huntress' | 'cleric'
/** Hero subclass chosen with Tengu's Mask; effects/abilities are not yet ported. */
export type ArmorAbilityId = 'ratmogrify' | 'heroic-leap' | 'shockwave' | 'wild-magic' | 'shadow-clone' | 'natures-power' | 'elemental-strike' | 'trinity' | 'elemental-blast' | 'smoke-bomb' | 'spectral-blades' | 'feint' | 'power-of-many' | 'endure' | 'warp-beacon' | 'death-mark' | 'spirit-hawk' | 'challenge' | 'ascended-form'
export type SubclassId = 'berserker' | 'gladiator' | 'battlemage' | 'warlock' | 'assassin' | 'freerunner' | 'sniper' | 'warden' | 'champion' | 'monk' | 'priest' | 'paladin'
/** `Combo.ComboMove` enum order is part of the rule contract. */
export type ComboMoveId = 'clobber' | 'slam' | 'parry' | 'crush' | 'fury'
export interface HeroState extends CharState {
  readonly kind: 'hero'
  /** `PitfallTrap.DelayedPit`: cells that collapse on the next hero turn. */
  readonly delayedPit?: { readonly positions: readonly number[]; readonly depth: number; readonly branch: number; readonly ignoreAllies: boolean }
  /** `SuperNovaTracker`: countdown/explosion state. */
  readonly superNova?: { readonly pos: number; readonly depth: number; readonly branch: number; readonly turnsLeft: number; readonly harmsAllies: boolean }
  /** `HeroDisguise`: cosmetic class override; the port has no class-specific hero sprite yet. */
  readonly disguise?: { readonly heroClass: HeroClass; readonly turns: number }
  /** `GravityChaosTracker`: periodic 3-cell push in a random direction. */
  readonly gravityChaos?: { readonly left: number; readonly positiveOnly: boolean; readonly idx: number; readonly blockedIds: readonly number[]; readonly delay: number }
  readonly heroClass: HeroClass
  readonly level: number
  readonly experience: number
  readonly strength: number
  /** `Imp.Quest.mirrorUsed`: VaultMirror reward taken. */
  readonly vaultMirrorUsed?: boolean
  readonly ready: boolean
  readonly inventory: readonly ItemId[]
  readonly equipment: Readonly<Record<EquipmentSlot, ItemId | null>>
  /** Web slice of MindVision buff: remaining turns for through-wall mob projection. */
  readonly mindVision?: number
  /**
   * `TalismanOfForesight.CharAwareness` buffs: the char is revealed through
   * walls for `turns` hero turns (upstream is a FlavourBuff with a `charID`).
   */
  readonly charAwareness?: readonly { readonly charId: ActorId; readonly turns: number }[]
  /**
   * `TalismanOfForesight.HeapAwareness` buffs: the heap cell is revealed for
   * `turns` hero turns; `depth`/`branch` gate it to the floor it was sensed on.
   */
  readonly heapAwareness?: readonly { readonly pos: Cell; readonly depth: number; readonly branch: number; readonly turns: number }[]
  /** Web slice of BlobImmunity from Potion of Purity. */
  readonly purityTurns?: number
  readonly viscosityDeferred?: number
  /** Web slice of Levitation buff. */
  readonly levitating?: number
  /** Trinity stored forms. */
  readonly trinityBody?: string
  readonly trinityMind?: string
  readonly trinitySpirit?: string
  /** Trinity spirit form window/item. */
  readonly spiritFormUntil?: number
  readonly spiritFormItemId?: string
  readonly spiritFormRingEffect?: string
  /** Trinity body form window/enchant. */
  readonly bodyFormUntil?: number
  readonly bodyFormEnchant?: string
  readonly bodyFormGlyph?: string
  /** Nature's Power window and extensions. */
  readonly naturesPowerUntil?: number
  readonly naturesPowerExtensions?: number
  /**
   * `SnipersMark`: the marked target id, its damage bonus and the window end.
   * `SnipersMark.set(object, bonus)` stores the latest non-bow missile hit.
   */
  readonly snipersMarkTargetId?: number
  readonly snipersMarkBonus?: number
  readonly snipersMarkUntil?: number
  /** Optional for old saves; set once via Tengu's Mask. */
  readonly subclass?: SubclassId
  /** Sparse talent points by generated talent id; absent means all zero. */
  readonly talents?: Readonly<Record<string, number>>
  /**
   * `HallowedFurrowTracker.count()`: total Hallowed Ground blob ticks this run.
   * Past 100 the blob grows furrowed grass instead of tall grass.
   */
  readonly hallowedFurrow?: number
  /**
   * `Hero.metamorphedTalents`: replaced talent -> replacement talent. Persisted
   * so a Scroll of Metamorphosis replacement survives save/load even though the
   * Web talent tree is a flat point map.
   */
  readonly metamorphedTalents?: Readonly<Record<string, string>>
  /** Set by Rat King's King's Crown exchange. */
  readonly armorAbility?: ArmorAbilityId
  /** Warrior Provoked Anger: next hit consumes this tracker. */
  readonly provokedAnger?: boolean
  /** Improvised Projectiles cooldown deadline in scheduler time. */
  readonly improvisedCooldown?: number
  /** HeavyBoomerang CircleBack: item returns to the throw cell after 5 time units. */
  readonly boomerangReturn?: { readonly itemId: ItemId; readonly returnPos: Cell; readonly returnAt: number; readonly levelId: LevelId }
  /**
   * `Crossbow.ChargedShot`: the Duelist charged her crossbow. The next regular
   * attack with it always hits; untipped darts gain bonus damage, tipped darts
   * gain uses and a 7x7 area, and a melee hit knocks the target back four
   * cells. Cleared by the attack, a dart hit, or unequipping the crossbow.
   */
  readonly crossbowCharged?: boolean
  /** Lethal Momentum: next attack has zero action delay. */
  readonly lethalMomentum?: boolean
  /**
   * `StoneOfIntuition.IntuitionUseTracker` (`revivePersists = true`): the first
   * guess is free, the second consumes the stone. Persisted as a hero marker
   * because the tracker has no rule effect beyond its presence.
   */
  readonly intuitionUseTracker?: boolean
  /** Iron Stomach food-immunity deadline in scheduler time. */
  readonly foodImmunityUntil?: number
  /** Rejuvenating Steps cooldown deadline in scheduler time. */
  readonly rejuvCooldownUntil?: number
  /** Heightened Senses mind-vision radius (Chebyshev cells). */
  readonly mindVisionRange?: number
  /** Duelist Strengthening Meal: remaining empowered attacks. */
  readonly physicalEmpowerUses?: number
  /** Duelist Patient Strike: the next melee attack gets bonus damage. */
  readonly patientStrike?: boolean
  /** Warrior Endure: damage-reduction deadline. */
  readonly endureUntil?: number
  /** Warrior Hold Fast deadline. */
  readonly holdFastUntil?: number
  /** Warden Barkskin flat armor. */
  readonly barkskin?: number
  /** Rogue Cached Rations: food dropped count. */
  readonly cachedRationsDropped?: number
  /** Rogue Enhanced Rings deadline. */
  readonly enhancedRingsUntil?: number
  /** Paladin Wall of Light state. */
  readonly lightWall?: { readonly cells: readonly number[]; readonly until: number; readonly original: readonly number[] }
  /** Cleric Bless deadline. */
  readonly blessUntil?: number
  /** Priest Holy Lance cooldown deadline. */
  readonly holyLanceReadyAt?: number
  /** Paladin Aura of Protection deadline/reduction. */
  readonly auraUntil?: number
  readonly auraReduction?: number
  /** Cleric Satiated Spells: pending spell shield. */
  readonly satiatedShield?: number
  /** Cleric Ascended Form deadline. */
  readonly ascendedUntil?: number
  /** `AscendBuff.spellCasts`: spells cast while ascended (Judgement scaling). */
  readonly ascendSpellCasts?: number
  /** `AscendBuff.flashCasts`: raises the next Flash charge cost. */
  readonly ascendFlashCasts?: number
  /** `AscendBuff.divineInverventionCast`: one Divine Intervention per form. */
  readonly ascendInterventionCast?: boolean
  /** Mage Warp Beacon: stored beacon location. */
  readonly warpBeacon?: { readonly levelId: string; readonly cell: number }
  /** Huntress Followup Strike: melee bonus target. */
  readonly followupStrikeTargetId?: number
  /** Death Mark Double Mark: second mark ready. */
  readonly deathMarkReady?: boolean
  /** Death Mark initial HP for Deathly Durability. */
  readonly deathMarkInitialHp?: number
  /** Wand Preservation recovery level. */
  readonly wandPreservationLevel?: number
  /** Cleric Power of Many powered ally. */
  readonly poweredAllyId?: ActorId
  /** Cleric Stasis: the removed ally kept dormant until the buff ends. */
  readonly stasisAllyId?: ActorId | null
  /** Monk focus and flurry cooldown. */
  readonly monkFocusUntil?: number
  readonly monkFlurryCooldownUntil?: number
  /** Monk inner energy and recent ability timestamp. */
  readonly innerEnergy?: number
  readonly monkAbilityAt?: number
  /** Duelist last weapon-ability type/time and free cleave window. */
  readonly lastWeaponAbility?: string
  readonly lastWeaponAbilityAt?: number
  readonly cleaveFreeUntil?: number
  /** Flail spin stacks and deadline. */
  readonly flailSpins?: number
  readonly flailSpinUntil?: number
  /** Scimitar sword dance deadline. */
  readonly swordDanceUntil?: number
  /** Quarterstaff defensive stance deadline. */
  readonly defensiveStanceUntil?: number
  /** `Wayward.WaywardBuff` remaining turns; divides weapon ACC by 5 while set. */
  readonly waywardUntil?: number
  /** Round Shield guard deadline. */
  readonly guardUntil?: number
  /** Ring of Might bonus currently folded into `strength`; MagicImmune can suppress it. */
  readonly ringStrengthBonus?: number
  /** Duelist weapon-ability charges. */
  readonly weaponCharges?: number
  readonly weaponPartialCharge?: number
  /** Berserker recovery cooldown. */
  readonly berserkRecoveringUntil?: number
  /** Assassin preparation turns. */
  readonly preparation?: number
  /** `Talent.BountyHunterTracker`: loot bonus captured when preparation strikes. */
  readonly bountyHunterLootBonus?: number
  /** Turn after which the Bounty Hunter loot bonus no longer applies. */
  readonly bountyHunterTrackerUntil?: number
  /** `Talent.ProtectiveShadowsTracker.barrierInc` (starts at 0.5). */
  readonly shadowBarrierInc?: number
  /** `Berry.SeedCounter`: every second Berry eaten drops a random seed. */
  readonly berrySeedCounter?: number
  /** Berserker active berserk deadline. */
  readonly berserkUntil?: number
  /** Berserker rage decay pause. */
  readonly rageLossBuffer?: number
  /** Deathless Fury next level. */
  readonly deathlessFuryReadyLevel?: number
  /** Berserker rage (0-150). */
  readonly rage?: number
  /** Warlock soul-mark target. */
  readonly soulMarkTargetId?: number
  /** Battlemage Empowered Strike uses. */
  readonly empoweredStrikeUses?: number
  /** Huntress Nature's Bounty berries dropped. */
  readonly naturesBountyDropped?: number
  /** Huntress Seer Shot cooldown deadline. */
  readonly seerShotReadyAt?: number
  /** Endure Even the Odds bonus. */
  readonly evenTheOddsUntil?: number
  readonly evenTheOddsBonus?: number
  /** Challenge duel deadline. */
  readonly challengeUntil?: number
  /** Challenge damage taken and end time. */
  readonly challengeDamageTaken?: number
  readonly challengeEndedAt?: number
  /** Challenge target id. */
  readonly challengeTargetId?: string
  /** Feint afterimage counter window. */
  readonly counterAbilityUntil?: number
  /** Feint Counter Ability uses. */
  readonly counterAbilityUses?: number
  /** Death Mark target id. */
  readonly deathMarkTargetId?: string
  /** Heroic Leap Double Jump: second leap window. */
  readonly doubleJumpUntil?: number
  /** Heroic Leap Double Jump: second leap available. */
  readonly doubleJumpReady?: boolean
  /** Duelist Precise Assault: next attack accuracy uses. */
  readonly preciseAssaultUses?: number
  /** Duelist Deadly Followup: melee damage bonus target. */
  readonly deadlyFollowupTargetId?: number
  /** Mage Lingering Magic: the next melee hit gets bonus damage. */
  readonly lingeringMagic?: boolean
  /** Duelist Liquid Agility: evasion deadline and next-attack accuracy uses. */
  readonly liquidAgilityUntil?: number
  readonly liquidAccuracyUses?: number
  /** Mage Arcane Vision: revealed enemy id and deadline. */
  readonly arcaneVisionTargetId?: number
  readonly arcaneVisionUntil?: number
  /** Mage Inscribed Power: remaining empowered wand casts. */
  readonly inscribedPowerUses?: number
  /** Mage Inscribed Power: bonus damage per empowered cast. */
  readonly inscribedPowerBonus?: number
  /** Duelist Swift Equip cooldown deadline. */
  readonly swiftEquipCooldown?: number
  /** Duelist Lethal Haste cooldown deadline. */
  readonly lethalHasteCooldown?: number
  /** Mage Empowering Meal: remaining empowered wand zaps. */
  readonly wandEmpowerUses?: number
  /** Mage Empowering Meal: bonus damage per empowered zap. */
  readonly wandEmpowerBonus?: number
  /** `PhysicalEmpower.dmgBoost` (BrokenHilt remains item). */
  readonly physicalEmpowerBoost?: number
  /** `PhysicalEmpower.left`: remaining empowered melee hits. */
  readonly physicalEmpowerLeft?: number
  /** Current armor ability charge; Web slice max 1. */
  readonly armorAbilityCharge?: number
  /** `ElementalStrike.ElementalStrikeFurrowCounter.count()`. */
  readonly elementalStrikeFurrowCount?: number
}
export type MobAiState = 'sleeping' | 'wandering' | 'investigating' | 'hunting' | 'fleeing' | 'passive'
/**
 * One missile stuck into a mob by `PinCushion` (`actors/buffs/PinCushion.java`).
 * `durability` is `MissileWeapon.durability` (a Java float, (0, MAX_DURABILITY])
 * and `level` is `Item.trueLevel`, which `MissileWeapon.isSimilar` compares.
 * A tipped dart is identified by its `typeId` (`isTippedDartType`); its tip
 * durability is what makes it survive a throw instead of becoming a plain Dart.
 */
export interface PinCushionItemSnapshot {
  readonly typeId: ContentId
  readonly quantity: number
  readonly durability: number
  readonly level: number
}
/** Versioned `PinCushion` snapshot; `items` is upstream's insertion order. */
export interface PinCushionState {
  readonly version: 1
  readonly items: readonly PinCushionItemSnapshot[]
}
/** `Thief`/`DM200`/`Golem` constructor-time `Random.oneOf` loot category. */
export type MobLootCategory = 'WEAPON' | 'ARMOR' | 'RING' | 'ARTIFACT'

export interface MobState extends CharState {
  readonly kind: 'mob'
  readonly ai: MobAiState
  readonly target: Cell | null
  readonly enemyId: ActorId | null
  readonly enemySeen: boolean
  readonly alerted: boolean
  readonly maxLevel: number
  readonly experience: number
  readonly goo: { readonly pumpedUp: number; readonly healInc: number } | null
  /** Levitation buff remaining turns; `flying` is restored when it expires. */
  /** Last damage instance was directly attributed to the hero (melee/wand/spell). */
  readonly lastDamageByHero?: boolean
  /** `NewbornFireElemental.targetingPos`: telegraphed fireball centre. */
  /** `GnollTrickster.combo`: sequential ranged hit counter. */
  /** `GreatCrab.moving`: every third getCloser spends the turn without moving. */
  readonly greatCrabMoving?: number
  /**
   * `GnollExile.seenNotifyCooldown`: shared by the "seen" message timer and
   * `beckon()`. Decrements every turn the hero is out of sight, so it can go
   * negative (upstream `int`, saved as `seen_notif_cd`).
   */
  readonly seenNotifyCooldown?: number
  readonly gnollTricksterCombo?: number
  readonly newbornTargetingPos?: number | null
  readonly levitationTurns?: number
  readonly levitationWasFlying?: boolean
  /**
   * `ChampionEnemy` buff subtype attached by `ChampionEnemy.rollForChampion`.
   * Upstream keeps this as a Buff; the Web port stores the rolled type on the
   * mob so the six passive modifiers (and Growing's float) survive save/load.
   */
  readonly championType?: ChampionType
  /** `ChampionEnemy.Growing.multiplier` (Java float, starts at 1.19f). */
  readonly championMultiplier?: number
  /** Growing `act()` count; one increment per completed 4-tick act. */
  readonly championActs?: number
  /** Thief only: item stolen from the hero and carried while fleeing. */
  readonly carriedItemId?: ItemId | null
  /** Constructor-time loot category for DM200/Golem/Thief; rolled once at spawn. */
  readonly lootCategory?: MobLootCategory
  /** `MasterThievesArmband.StolenTracker.itemWasStolen()`: suppress this mob's direct loot. */
  readonly stolenItem?: boolean
  /**
   * `PinCushion` buff: thrown missiles currently stuck in this mob. `detach`
   * drops them at the mob's cell (upstream releases every buff from
   * `Char.onRemove`), so this list must survive save/restore.
   */
  readonly pinCushion?: PinCushionState
  /**
   * `PrismaticImage.deathTimer`: while >0 the destroyed image stays as a
   * paralysed actor for that many ticks before it is removed.
   */
  readonly prismaticDeathTimer?: number
  /** `WandOfRegrowth.Lotus.wandLvl`: aura radius and seed-preservation level. */
  readonly lotusWandLevel?: number
  /** `MimicTooth.stealthyMimics()`: appears as a plain chest. */
  readonly mimicStealthy?: boolean
  /** `LuckProc.ringLevel`: set by a Lucky enchant proc, read on death. */
  readonly luckProcLevel?: number
  /** `ElementalStrike.ElementalStrikeLuckyTracker`: one Lucky drop per target. */
  readonly elementalStrikeLucky?: boolean
  /** Corrupting enchant: permanent ally with a 1%/turn max-HP drain. */
  readonly corrupted?: boolean
  /** Corruption.partialDamage accumulator. */
  readonly corruptionPartial?: number
  /** `GnollGuard.sapperID`: stable actor id; null means unlinked. Stale ids grant no armor. */
  readonly crystalGuardianRecovering?: boolean
  /** `VaultSentry.scanDirs` / scanning state. */
  readonly vaultSentryScanDirs?: readonly (readonly number[])[]
  readonly vaultSentryScanDirIdx?: number
  readonly vaultSentryScanLength?: number
  readonly vaultSentryScanWidth?: number
  readonly vaultSentryCooldown?: number
  readonly vaultSentryAfterScanCooldown?: number
  readonly vaultSentryScansAfterCooldown?: number
  readonly vaultSentryScansMade?: number
  readonly vaultSentryRecentZaps?: readonly number[]
  readonly vaultSentryWarning?: boolean
  /** `VaultBossElemental.form` and per-fight form usage limits. */
  readonly vaultBossForm?: 'fire' | 'frost' | 'shock'
  readonly vaultBossFormChances?: readonly number[]
  readonly vaultBossEnvCooldown?: number
  readonly vaultBossSpCooldown?: number
  readonly vaultBossSpTarget?: number
  readonly vaultBossLastEnemyPos?: number
  readonly vaultBossWeakAnnounced?: boolean
  readonly vaultBossLightningOfs?: number
  /** `VaultMirror.reward`: class-specific item generated at paint time. */
  /** `Imp.seenBefore` first-sight yell latch. */
  readonly impSeenBefore?: boolean
  readonly beeLevel?: number
  /** One-shot `Bestiary.setSeen` marker for neutral sighted NPCs. */
  readonly bestiarySeen?: boolean
  /** `Sheep.lifespan`: >=20 woolly-bomb sheep can be dispelled by interaction. */
  readonly sheepLifespan?: number
  readonly beePotPos?: number
  readonly beePotHolder?: number
  /** `Statue.weapon()` generated at room paint. */
  readonly statueWeapon?: { readonly typeId: ContentId; readonly level: number; readonly enchantment?: string }
  /**
   * `ArmoredStatue.armor`: `Generator.randomArmor()` + `Armor.inscribe(Glyph)`
   * with `cursed = false`. `cursedKnown` is the armor instance flag while the
   * statue is alive; `ArmoredStatue.die` runs `identify(false)` before dropping.
   */
  readonly statueArmor?: {
    readonly typeId: ContentId
    readonly level: number
    readonly cursed: boolean
    readonly cursedKnown: boolean
    readonly glyph?: string
  }
  /** `Mimic.spawnAt(pos, item)`: exact heap item carried before opening. */
  readonly mimicItem?: { readonly typeId: ContentId; readonly quantity: number; readonly level?: number; readonly cursed?: boolean }
  readonly vaultMirrorReward?: {
    readonly typeId: ContentId
    readonly level: number
    readonly charges?: number
    readonly enchantment?: string
    readonly glyph?: string
  }
  /** `VaultLaser.laserDirs` / shot timing. */
  readonly vaultLaserDirs?: readonly Cell[]
  readonly vaultLaserDirIdx?: number
  readonly vaultLaserCooldown?: number
  readonly vaultLaserAfterShotCooldown?: number
  readonly vaultLaserShotsAfterCooldown?: number
  readonly vaultLaserShotsFired?: number
  readonly vaultLaserWarning?: boolean
  /** `Mob.activateSteathGameplayBehaviour`: dwarven-vault stealth patrol AI. */
  readonly stealthGameplay?: boolean
  /** `Mob.setupStealthGameplayWanderPositions`: pre-set patrol cells (defaults to [pos]). */
  readonly stealthWanderPositions?: readonly Cell[]
  readonly stealthWanderIdx?: number
  /** `Mob.investigatingTurns`: first investigating turn has a lower detection chance. */
  readonly investigatingTurns?: number
  readonly crystalGuardianVariant?: 'blue' | 'green' | 'red'
  /** CrystalSpire: successful interact calls, Java float cooldown and queued waves. */
  readonly crystalSpireHits?: number
  readonly crystalSpireCooldown?: number
  readonly crystalSpireTargetedCells?: readonly (readonly Cell[])[]
  readonly crystalSpireVariant?: 'blue' | 'green' | 'red'
  /** CrystalWisp constructor Int(3), stored as upstream sprite class identity. */
  readonly crystalWispVariant?: 'blue' | 'green' | 'red'
  /** GnollGeomancer: constructor int cooldown, persistent RockArmor ShieldBuff and ability queue. */
  readonly gnollGeomancerHits?: number
  readonly gnollGeomancerAbilityCooldown?: number
  readonly gnollGeomancerLastAbilityWasRockfall?: boolean
  readonly gnollGeomancerRockArmor?: number
  readonly gnollGeomancerSapperId?: ActorId | null
  readonly gnollGeomancerSapperSpawns?: readonly Cell[]
  readonly gnollGeomancerThrowingRocksFromPos?: readonly Cell[]
  readonly gnollGeomancerThrowingRockToPos?: Cell
  readonly gnollGuardSapperId?: ActorId | null
  readonly gnollSapperSpawnPos?: Cell
  readonly gnollSapperPartnerId?: ActorId | null
  /** Pinned int; Java compound -= dmg/10f truncates after each damage call. */
  readonly gnollSapperAbilityCooldown?: number
  readonly gnollSapperLastAbilityWasRockfall?: boolean
  readonly gnollSapperThrowingRockFromPos?: Cell
  readonly gnollSapperThrowingRockToPos?: Cell
  /** Guard can only use its chain pull once. */
  readonly chainsUsed?: boolean
  /** Necromancer-owned minion link. */
  readonly summonerId?: ActorId | null
  /** Brute has entered its once-only rage/shield phase. */
  readonly hasRaged?: boolean
  /** ArmoredRage's 3-turn shield-drain counter. */
  readonly webCooldown?: number
  readonly ventCooldown?: number
  readonly ghoulPartnerId?: ActorId | null
  readonly focused?: boolean
  /** Shadow clone damage bonus. */
  readonly shadowBladeBonus?: number
  readonly shadowClone?: boolean
  /** Defense skill frozen at ShadowAlly summon time (hero.level + 4). */
  readonly shadowDefenseSkill?: number
  /** Spirit Hawk vision radius, remaining lifetime and dodge count. */
  readonly hawkView?: number
  readonly hawkTimeRemaining?: number
  readonly hawkDodgesUsed?: number
  /** SmokeBomb NinjaLog Body Replacement rank, used for its 20*points HP and DR. */
  readonly ninjaLogPoints?: number
  /** Duelist Feint afterimage. */
  readonly afterImage?: boolean
  readonly focusCooldown?: number
  readonly enemyTeleCooldown?: number
  readonly blinkCooldown?: number
  /** Trap.HazardAssistTracker expiration in the level's scheduler clock. */
  readonly hazardAssistUntil?: number
  /**
   * `Mob.recentlyAttackedBy`: characters that hit this mob while it was
   * HUNTING. The next hunting turn may switch to one that is visible and
   * attackable or closer, then clears the list.
   */
  readonly recentAttackerIds?: readonly number[]
  /** `Spinner.lastEnemyPos`: the enemy cell the last web was aimed from. */
  readonly spinnerLastEnemyPos?: number
  /** `Corrupting.CorruptingTracker` marker: the killing blow procs Corruption. */
  readonly corruptingTracker?: boolean
  /** `CorruptingTracker.powerMulti = max(1f, procChance)` (adrenaline scaling). */
  readonly corruptingPowerMulti?: number
  /** `CorpseDust.DustWraith` marker plus its per-wraith hero attack counter. */
  readonly dustWraith?: boolean
  dustWraithAtkCount?: number
  readonly eyeBeamCooldown?: number
  /** `Eye.beamTarget`: the queued death-gaze aim cell; -1 when unset. */
  readonly eyeBeamTarget?: number
  /** `Eye.beamCharged`: the gaze is charged and fires on its next attack. */
  readonly eyeBeamCharged?: boolean
  /** `RipperDemon.lastEnemyPos`: previous target cell used to aim the leap. */
  readonly ripperLastEnemyPos?: number
  /** `RipperDemon.leapPos`: the queued leap destination; -1 when unset. */
  readonly ripperLeapPos?: number
  /** `RipperDemon.leapCooldown` (float, decremented per act while not paralysed). */
  readonly ripperLeapCooldown?: number
  /** `DemonSpawner.spawnCooldown` (float; damage subtracts from it). */
  readonly demonSpawnerCooldown?: number
  /** `DemonSpawner.spawnRecorded`: this spawner has been counted in Statistics. */
  readonly demonSpawnerSpawnRecorded?: boolean
  readonly elementalCooldown?: number
  readonly tenguPhase?: number
  readonly tenguJumps?: number
  readonly tenguAbilitiesUsed?: number
  readonly tenguCooldown?: number
  /** `Tengu.abilityCooldown`; -1 means "roll a fresh 1-4 turn delay". */
  readonly tenguAbilityCooldown?: number
  readonly tenguLastAbility?: string
  readonly dm300Phase?: number
  readonly dm300Supercharged?: boolean
  readonly dm300Cooldown?: number
  readonly dm300DigCooldown?: number
  readonly dm300LastAbility?: string
  readonly pylonActive?: boolean
  readonly pylonRotation?: number
  readonly ratmogrifyTurns?: number
  readonly ratmogrifyOriginalTypeId?: ContentId
  /** `DwarfKing.phase`: 1 before the throne phase, 2 while the barrier is up, 3 after it breaks. */
  readonly dwarfPhase?: number
  /** `DwarfKing.summonCooldown`; a float because damage subtracts `dmgTaken/8f`. */
  readonly dwarfSummonCooldown?: number
  /** Legacy field kept for save compatibility; DK waves use `dwarfSummonsMade`. */
  readonly dwarfWaves?: number
  /** `Viscosity.DeferedDamage.damage` accumulated by a phase-3 Dwarf King. */
  readonly dwarfDeferred?: number
  /** `DwarfKing.summonsMade`, the wave/type counter. */
  readonly dwarfSummonsMade?: number
  /** `DwarfKing.abilityCooldown`; damage subtracts `dmgTaken/8f`. */
  readonly dwarfAbilityCooldown?: number
  /** `DwarfKing.lastAbility`: 0 NONE, 1 LINK, 2 TELE. */
  readonly dwarfLastAbility?: number
  /** `DwarfKing.Summoning` buffs in delay order: pedestal cell + mob class + ticks left. */
  readonly dwarfSummons?: readonly { readonly pos: number; readonly typeId: ContentId; readonly delay: number; readonly dueAt?: number }[]
  /** `DwarfKing.DKBarrior.partialLostShield`; the barrier loses 1 shield per full point. */
  readonly dwarfBarrierPartial?: number
  /** Subjects linked by `LifeLink` to the king (`DwarfKing.lifeLinkSubject`). */
  readonly dwarfLifelinkIds?: readonly ActorId[]
  /** `LifeLink` is appended for 100 ticks; expiry is independent of the king act. */
  readonly dwarfLifelinkExpiries?: readonly { readonly id: ActorId; readonly until: number }[]
  /** A subject summoned during phase 2 carries `DwarfKing.KingDamager`. */
  readonly dwarfKingDamager?: boolean
  /** `YogDzewa.phase`: 0 before notice, 1-4 per fist phase, 5 after the last fist dies. */
  readonly yogPhase?: number
  /** `YogDzewa.summonCooldown` (NormalFloat 10-15, decremented each act). */
  readonly yogSummonCooldown?: number
  /** `YogDzewa.abilityCooldown` (death-ray scheduler). */
  readonly yogAbilityCooldown?: number
  /** `YogDzewa.fistSummons`: the three remaining fist classes in shuffled order. */
  readonly yogFistSummons?: readonly ContentId[]
  /** `YogDzewa.regularSummons`: the shuffled minion rotation. */
  readonly yogRegularSummons?: readonly ContentId[]
  /** Number of entries removed from the front of `regularSummons`. */
  readonly yogRegularSummonIndex?: number
  /** `YogDzewa.targetedCells`: cells queued for the next death-ray volley. */
  readonly yogBeamTargets?: readonly number[]
  /** The queued volley's `spend()` delay; 0 when no volley is queued. */
  readonly yogBeamDelay?: number
  /** Legacy beam warning marker kept for save compatibility. */
  readonly yogBeamWarning?: number
  /** `YogFist.rangedCooldown`. */
  readonly yogFistRangedCooldown?: number
  /** `Viscosity.DeferedDamage` accumulated by a Rusted Fist. */
  readonly yogFistDeferred?: number
  /** `YogFist.invulnWarned`: only the first near-Yog hit attempt logs a warning. */
  readonly yogFistInvulnWarned?: boolean
  /** `BrightFist`/`DarkFist` one-shot half-HP teleport. */
  readonly yogFistTeleported?: boolean
  /** Legacy field kept for save compatibility; pinned upstream has no fist revive. */
  readonly yogFistRevived?: boolean
  readonly lifetime?: number
  /** `DirectableAlly.defendingPos` (DriedRose.GhostHero DIRECT). */
  readonly defendingPos?: number
  /** `DirectableAlly.movingToDefendPos`. */
  readonly movingToDefendPos?: boolean
  /** SirensSong `Enthralled` (AllyBuff) converted this mob into a hero ally. */
  readonly enthralled?: boolean
  /** A PrismaticGuard-summoned ally (upstream `PrismaticImage`). */
  readonly prismaticImage?: boolean
  /** `PowerOfMany.LightAlly.cls`, the random hero class picked on summon. */
  readonly lightAllyClass?: HeroClass
  /** `PowerOfMany.LightAlly.defenseSkill` (= hero level + 4 at summon). */
  readonly lightAllyDefenseSkill?: number
  /** `Elemental.setSummonedALly()` / `SummonElemental.InvisAlly`: an allied summon. */
  readonly summonedAlly?: boolean
}
export type ItemLocation =
  | { readonly kind: 'inventory'; readonly ownerId: ActorId; readonly containerId: ItemId | null }
  | { readonly kind: 'equipped'; readonly ownerId: ActorId; readonly slot: EquipmentSlot }
  | { readonly kind: 'heap'; readonly levelId: LevelId; readonly cell: Cell }
  | { readonly kind: 'pending'; readonly requestId: string }
export interface ItemState {
  readonly id: ItemId
  readonly typeId: ContentId
  readonly quantity: number
  readonly level: number
  readonly levelKnown: boolean
  readonly cursed: boolean
  readonly cursedKnown: boolean
  readonly identified: boolean
  readonly location: ItemLocation
  /** Wand charges; absent for non-wands. Upstream Wand.curCharges. */
  readonly charges?: number
  /** MagesStaff: currently imbued wand type. */
  readonly imbuedWand?: ContentId
  readonly components: readonly ComponentState[]
}
export interface HeapState {
  readonly cell: Cell
  readonly type: string
  readonly seen: boolean
  /** `Heap.setHauntedIfCursed`: opening spawns a Wraith (or curses the hero). */
  readonly haunted?: boolean
  /** `Heap.autoExplored`: heaps created after level generation never block exploration. */
  readonly autoExplored?: boolean
  readonly itemIds: readonly ItemId[]
  readonly components: readonly ComponentState[]
}
/**
 * One `Level.plants` entry. `kind` is the `plants.ts` `PlantKind`; the codec
 * that validates it is `plants.ts decodePlants` (`PLANTS_SAVE_VERSION`), and
 * the runtime owner is the engine. Stored per level because upstream plants
 * live on their `Level` and are saved with it.
 */
export interface MapPlantState {
  readonly kind: string
  readonly pos: Cell
}
export type LevelTransitionType = 'surface' | 'regular-entrance' | 'regular-exit' | 'branch-entrance' | 'branch-exit'
export interface LevelTransition {
  /** Exact upstream type; optional only for legacy v1 saves/providers. */
  readonly type?: LevelTransitionType
  /** Destination anchor type; surface uses null. */
  readonly destinationType?: LevelTransitionType | null
  /** Upstream centerCell, which need not be the geometric rectangle center. */
  readonly centerCell?: Cell
  readonly id: string
  readonly cells: readonly Cell[]
  readonly destinationDepth: number
  readonly destinationBranch: number
  readonly destinationCell: Cell | null
  readonly kind: 'entrance' | 'exit' | 'branch'
}
export interface MapState {
  readonly id: LevelId
  readonly typeId: ContentId
  readonly depth: Depth
  /** Environment atlas selector; absent means sewer (legacy saves). */
  readonly tileset?: 'sewer' | 'prison' | 'caves' | 'city' | 'halls'
  readonly branch: 0 | 1
  readonly width: number
  readonly height: number
  /** Exact pinned Terrain integer codes, row-major: x + y * width. */
  readonly terrain: readonly number[]
  readonly passable: readonly boolean[]
  readonly solid: readonly boolean[]
  readonly water: readonly boolean[]
  readonly pit: readonly boolean[]
  readonly heroFov: readonly boolean[]
  readonly visited: readonly boolean[]
  readonly mapped: readonly boolean[]
  /** Level.cleanWalls/updateDiscoverable; eligibility for discovery, never exploration. */
  readonly discoverable?: readonly boolean[]
  readonly locked: boolean
  readonly transitions: readonly LevelTransition[]
  readonly heaps: readonly HeapState[]
  readonly mobIds: readonly ActorId[]
  readonly components: readonly ComponentState[]
  /** Persistent map hazards (toxic gas, webs). */
  readonly hazards?: readonly HazardState[]
  /**
   * `Level.plants`: cell -> plant. Absent on levels that have never grown a
   * plant. Codec: `plants.ts encodePlants`/`decodePlants`.
   */
  readonly plants?: readonly MapPlantState[]
}
export type HazardKind = 'toxic-gas' | 'web' | 'fire' | 'freezing' | 'paralytic-gas' | 'electricity' | 'confusion-gas' | 'corrosive-gas' | 'smoke-screen' | 'regrowth' | 'storm-cloud' | 'blizzard' | 'inferno' | 'stench-gas' | 'vault-flame' | 'sacrificial-fire' | 'hallowed-terrain'
/**
 * `SacrificialFire.prize`: the exact roll kept in the blob until the fire is
 * consumed. `affix` preserves the rolled upstream enchantment class even when
 * the Web runtime cannot execute it (the `ItemState` metadata is written on
 * drop). Gold prizes use `typeId: item:gold` and their `quantity`.
 */
export interface HazardSacrificeAffix {
  readonly affixId: string
  readonly upstreamClass: string
  readonly tier: 'common' | 'uncommon' | 'rare' | 'curse'
  readonly curse: boolean
  readonly runtimeId: string | null
}
export interface HazardSacrificePrize {
  readonly typeId: ContentId
  readonly quantity: number
  readonly level: number
  readonly cursed: boolean
  readonly cursedKnown: boolean
  readonly enchantment?: string
  readonly affix?: HazardSacrificeAffix
}
/** Versioned `SacrificialFire` blob state (`bonus_spawns` + `prize`). */
export interface HazardSacrificialFireState {
  readonly version: 1
  readonly bonusSpawns: number
  readonly prize: HazardSacrificePrize
}
export interface HazardState {
  readonly id: number
  readonly kind: HazardKind
  readonly levelId: LevelId
  readonly cells: readonly number[]
  /**
   * Per-cell strength aligned with `cells` (upstream `Blob.cur`): fire
   * intensity, or gas/freezing volume. Webs and electricity use `turns` only;
   * old saves may omit gas intensity and fall back to the turn counter.
   */
  readonly intensity?: readonly number[]
  /**
   * `CorrosiveGas.strength` (blob-wide, not per cell). `Blob.seed` leaves it at
   * 0; the seeding source calls `setStrength`, which only ever raises it.
   * Absent means 0, so saves written before the Corrosion buff keep the
   * initial Corrosion damage of 1.
   */
  readonly strength?: number
  /** `CorrosiveGas.source` (class name) used by `Corrosion.onDeath`. */
  readonly corrosiveSource?: string
  readonly turns: number
  readonly lastTick: number
  /** `VaultFlameTraps.curCooldowns`, aligned with `cells`. */
  readonly vaultFlameCooldowns?: readonly number[]
  /** `VaultFlameTraps.afterTriggerCooldowns`, aligned with `cells`. */
  readonly vaultFlameAfter?: readonly number[]
  /** `VaultFlameTraps.triggersAfterCooldown`, aligned with `cells`. */
  readonly vaultFlameTriggers?: readonly number[]
  /** `SacrificialFire`: `bonusSpawns` and the paint-time `prize`. */
  readonly sacrificialFire?: HazardSacrificialFireState
}
export interface RandomState {
  readonly algorithm: 'java-random-48-mx3-v1'
  /** Bottom/base first, top/current last; seeds are unsigned internal 48-bit decimals. */
  readonly stack: readonly { readonly seed48: string; readonly draws: string }[]
}
export interface SchedulerState {
  readonly now: number
  readonly currentActorId: ActorId | null
  readonly nextActorId: number
  /** Explicit Web tie traversal, retained across saves; not a Java HashSet parity claim. */
  readonly actorOrder: readonly ActorId[]
}
export interface DeveloperState {
  readonly enabled: boolean
  readonly tainted: boolean
  readonly fullVision: boolean
  readonly invulnerable: boolean
}
export interface LogEntry {
  readonly sequence: number
  readonly commandId: string | null
  readonly time: number
  readonly level: 'info' | 'warning' | 'positive' | 'negative' | 'debug'
  readonly messageKey: string
  readonly args: JsonObject
}
export interface ItemSelectionRequest {
  readonly kind: 'item'
  readonly requestId: string
  readonly sourceItemId: ItemId
  readonly candidates: readonly ItemId[]
  readonly cancel: 'allowed' | 'confirm-consumption' | 'forbidden'
}
/** Restored when a cancellation confirmation is declined. */
export interface TalentResumeSelection {
  readonly kind: 'talent'
  readonly requestId: string
  readonly sourceItemId?: ItemId
  readonly stage: 'choose' | 'replace'
  readonly identifiedByUse: boolean
  readonly consumeSource?: boolean
  readonly tier?: 1 | 2 | 3
  readonly replacing?: string
  readonly candidates: readonly string[]
}
/** `MiningLevel` entry/exit confirmation. */
export interface MiningTransitionSelection {
  readonly kind: 'entry' | 'exit'
  readonly sourceLevelId: LevelId
  readonly transitionId: string
  readonly ownerLevelId: LevelId
}
/** `Chasm.heroJump` landing choice. */
export interface ChasmJumpSelection {
  readonly levelId: LevelId
  readonly from: number
  readonly cell: number
}
/** `WndEnergizeItem` melts: `energy` for the stack, `unitEnergy` for one unit. */
export interface EnergizeSelection {
  readonly energy: number
  readonly unitEnergy: number
}
/** Restored when an affix-cancel confirmation is declined. */
export interface AffixResumeSelection {
  readonly itemId: ItemId
  readonly affix: 'enchantment' | 'glyph'
  readonly options: readonly string[]
  readonly sourceItemId?: ItemId
}
/**
 * `ScrollOfEnchantment`/`WndEnchantSelect`: pick one of three offered weapon
 * enchantments (or armor glyphs). `confirm` with the affix id resolves it;
 * `cancel` opens the scroll's own `WndConfirmCancel`.
 */
export interface AffixSelectionRequest {
  readonly kind: 'affix'
  readonly requestId: string
  readonly itemId: ItemId
  readonly affix: 'enchantment' | 'glyph'
  readonly options: readonly string[]
  readonly cancel: 'allowed'
  /** The detached scroll this affix comes from. */
  readonly sourceItemId?: ItemId
}
export interface ConfirmationSelectionRequest {
  readonly kind: 'confirmation'
  readonly requestId: string
  readonly messageKey: string
  readonly options: readonly string[]
  readonly cancel: 'allowed' | 'forbidden'
  readonly messageKeys?: readonly string[]
  readonly promptMessageKey?: string
  readonly resume?: TalentResumeSelection
  readonly miningTransition?: MiningTransitionSelection
  readonly chasmJump?: ChasmJumpSelection
  readonly energize?: EnergizeSelection
  /** `ScrollOfEnchantment` bag-cancel warning: a fresh bag request to reopen. */
  readonly itemResume?: ItemSelectionRequest
  /** `WndEnchantSelect` cancel warning: reopen the same three options. */
  readonly affixResume?: AffixResumeSelection
}
export interface SubclassSelectionRequest {
  readonly kind: 'subclass'
  readonly requestId: string
  readonly itemId: ItemId
  readonly options: readonly SubclassId[]
  readonly cancel: 'forbidden'
}
export interface CrownSelectionRequest {
  readonly kind: 'crown'
  readonly requestId: string
  readonly itemId: ItemId
  readonly options: readonly string[]
  readonly cancel: 'allowed'
}
export interface ArmorAbilitySelectionRequest {
  readonly kind: 'armor-ability'
  readonly requestId: string
  readonly options: readonly ArmorAbilityId[]
  readonly cancel: 'forbidden'
}
export interface TrinityFormSelectionRequest {
  readonly kind: 'trinity-form'
  readonly requestId: string
  readonly form: 'body' | 'mind' | 'spirit'
  readonly candidates: readonly ItemId[]
  readonly cancel: 'allowed'
}
export interface WarpBeaconSelectionRequest {
  readonly kind: 'warp-beacon'
  readonly requestId: string
  readonly options: readonly ('teleport' | 'clear' | 'cancel')[]
  readonly cancel: 'allowed'
}
/** `PotionOfDivineInspiration.drink` -> WndOptions with the four talent tiers. */
export interface TalentTierSelectionRequest {
  readonly kind: 'talent-tier'
  readonly requestId: string
  readonly itemId: ItemId
  readonly options: readonly (1 | 2 | 3 | 4)[]
  readonly boosted: readonly (1 | 2 | 3 | 4)[]
  readonly cancel: 'allowed' | 'forbidden'
}
/**
 * `ScrollOfMetamorphosis` two-step choice: first an owned class talent to
 * replace, then one of the generated per-class replacement options. The
 * command is `select-item` with the talent id in `itemId`.
 */
export interface TalentSelectionRequest {
  readonly kind: 'talent'
  readonly requestId: string
  /** Absent for `RandomTransmogrify`'s origin-less positive branch. */
  readonly sourceItemId?: ItemId
  readonly stage: 'choose' | 'replace'
  readonly identifiedByUse: boolean
  /** `RandomTransmogrify` opens the window without consuming the origin wand. */
  readonly consumeSource?: boolean
  readonly tier?: 1 | 2 | 3
  readonly replacing?: string
  readonly candidates: readonly string[]
  readonly cancel: 'allowed'
}
export type SelectionRequest =
  | ItemSelectionRequest
  | ConfirmationSelectionRequest
  | SubclassSelectionRequest
  | CrownSelectionRequest
  | ArmorAbilitySelectionRequest
  | TrinityFormSelectionRequest
  | WarpBeaconSelectionRequest
  | TalentTierSelectionRequest
  | TalentSelectionRequest
  | AffixSelectionRequest
export interface PresentationTicket {
  readonly token: string
  readonly commandId: string
  readonly eventIds: readonly string[]
}
export interface EndedPhase {
  readonly kind: 'ended'
  readonly reason: 'hero-dead' | 'slice-complete' | 'victory'
}
export type EnginePhase =
  | { readonly kind: 'awaiting-command' }
  | { readonly kind: 'awaiting-selection'; readonly request: SelectionRequest }
  | { readonly kind: 'awaiting-presentation'; readonly ticket: PresentationTicket }
  | EndedPhase
export interface RunStatistics {
  readonly goldCollected: number
  readonly monstersSlain: number
  readonly itemsCrafted: number
  readonly foodEaten: number
  readonly bossesSlain: number
  readonly deepestFloor: number
  /** `Statistics.piranhasKilled`; absent in old saves. */
  readonly piranhasKilled?: number
  /** `Statistics.ankhsUsed` (unblessed ankh resurrections). */
  readonly ankhsUsed?: number
  /** `Statistics.qualifiedForBossChallengeBadge`; false once Goo pumps/heals. */
  readonly bossChallengeQualified?: boolean
  /** Per-depth `qualifiedForBossChallengeBadge` failures (depth -> true). */
  readonly bossChallengeFailed?: Readonly<Record<string, boolean>>
  /** `Statistics.qualifiedForNoKilling`: this non-boss floor still has no enemy deaths. */
  readonly qualifiedForNoKilling?: boolean
  /** `Statistics.completedWithNoKilling`: every previous new floor stayed kill-free. */
  readonly completedWithNoKilling?: boolean
  /** Bag typeIds bought from shops this run. */
  readonly boughtBags?: readonly string[]
  /** Highest Gladiator combo count reached this run. */
  readonly maxCombo?: number
  /** `Badges.validateClericUnlock` fired from a successful curse removal. */
  readonly unlockedCleric?: boolean
  /** `Statistics.qualifiedForRandomVictoryBadge`. */
  readonly randomVictoryQualified?: boolean
  /** `Statistics.upgradesUsed` / `sneakAttacks` (class unlock badges). */
  upgradesUsed?: number
  sneakAttacks?: number
  thrownAttacks?: number
  /** `Badges.validateGrimWeapon`: a Grim proc killed an enemy this run. */
  grimWeaponKill?: boolean
  /** Enemy deaths while Trap.HazardAssistTracker is attached. */
  readonly hazardAssistedKills?: number
  /** `Statistics.spawnersAlive` (saved under "spawnersAlive"); 0..4 Halls spawners. */
  readonly spawnersAlive?: number
  /** `Statistics.amuletObtained` (saved under "amuletObtained"); absent in old saves. */
  readonly amuletObtained?: boolean
  /** `Statistics.highestAscent` (saved under "maxAscent"); 0 until the ascent starts. */
  readonly highestAscent?: number
  /** `Statistics.ascended`; set when the hero reaches the surface with the amulet. */
  readonly ascended?: boolean
  /** `Statistics.gameWon`; Dungeon.win on amulet end/surface win, false on failure. */
  readonly gameWon?: boolean
  /**
   * `Statistics.questScores`: five int slots (0 Ghost, 1 Wandmaker, 2 Blacksmith,
   * 3 Imp/Vault, 4 unused). Negative penalties are stored; only positive slots
   * score. Absent in saves written before quest scoring.
   */
  readonly questScores?: readonly number[]
  /**
   * `Statistics.bossScores`: five int slots (0 Goo, 1 Tengu, 2 DM-300,
   * 3 Dwarf King, 4 Yog-Dzewa). Boss kills add score, boss hazards subtract;
   * only positive slots score. Absent in saves written before boss scoring.
   */
  readonly bossScores?: readonly number[]
  /**
   * `Statistics.floorsExplored`: depth -> `RegularLevel.levelExplorePercent`
   * (0, 0.2, 0.5 or 1). Recorded at run failure/win and when leaving a floor.
   * Absent in saves written before exploration scoring.
   */
  readonly floorsExplored?: Readonly<Record<string, number>>
  /** `Statistics.qualifiedForBossRemainsBadge`: remains spawned on a boss floor. */
  readonly qualifiedForBossRemainsBadge?: boolean
  /** Set at boss death while carrying a remains item (BOSS_SLAIN_REMAINS). */
  readonly bossRemainsBadgeEarned?: boolean
}
export interface WorldState {
  readonly schemaVersion: typeof CONTRACT_VERSION
  readonly revision: number
  readonly runId: string
  readonly seed: Seed
  readonly currentLevelId: LevelId
  readonly hero: HeroState
  readonly mobs: readonly MobState[]
  /** Non-character actors only; hero/mobs must not be duplicated here. */
  readonly actors: readonly ActorState[]
  readonly items: readonly ItemState[]
  readonly levels: readonly MapState[]
  readonly gold: number
  readonly phase: EnginePhase
  readonly scheduler: SchedulerState
  readonly random: RandomState
  readonly developer: DeveloperState
  readonly log: readonly LogEntry[]
  /** Identification pools, generation quotas, quests, statistics and other registered codecs. */
  readonly systems: readonly ComponentState[]
  /** Ported Statistics fields used by badge validators; optional for old saves. */
  readonly statistics?: RunStatistics
  /** `Dungeon.fail(cause)` classification for the final ranking row (null = unknown). */
  readonly deathCause?: string
  /** `Dungeon.customSeedText`: a player-entered seed disables prior-run remains items. */
  readonly customSeedText?: string
  /** `Dungeon.daily`: daily runs never interact with remains. */
  readonly daily?: boolean
  /** `Dungeon.dailyReplay`: a replay of an already-recorded daily (transient upstream). */
  readonly dailyReplay?: boolean
  /** Unconsumed `Bones.dat` record for this run (spawns once at its depth). */
  readonly bones?: import('./bones').BonesIncoming
  /** Record written by `Bones.leave()` when the hero dies (the adapter persists it). */
  readonly bonesLeave?: import('./bones').BonesIncoming
  /**
   * `Dungeon.quickslot`: exactly six `QuickslotEntry | null` slots. A real
   * `ItemId` refers to a hero-owned item (inventory or equipped); the same item
   * never occupies two slots. A `{ placeholder: ContentId }` entry is a
   * quantity-0 leftover of a used-up stackable item and never refers to a live
   * item id. Old saves omit the field and load as six empty slots.
   */
  readonly quickslots?: readonly (QuickslotEntry | null)[]
}
export interface CommandMeta { readonly id: string; readonly expectedRevision: number }
/** `Item.execute(hero, action)` names exposed by the Web item command.
 * `ability` is the Duelist RingOfForce.AC_ABILITY surface. */
export type UseItemAction = 'snack' | 'eat' | 'store' | 'prick' | 'feed' | 'root' | 'read' | 'add' | 'summon' | 'direct' | 'outfit' | 'cast' | 'brew' | 'energize' | 'scry' | 'activate' | 'zap' | 'set' | 'return' | 'insert' | 'imbue' | 'tip' | 'clean' | 'shatter' | 'ability'
export type PlayerCommandPayload = (
  | { readonly type: 'move'; readonly cell: Cell }
  | { readonly type: 'wait' }
  /** `Toolbar` long click / hidden rest button: `Hero.rest(true)`. */
  | { readonly type: 'rest' }
  | { readonly type: 'search' }
  | { readonly type: 'attack'; readonly targetId: ActorId }
  /** `Combo.useMove`: parry acts immediately; the other moves act on `targetId`. */
  | { readonly type: 'combo-move'; readonly move: ComboMoveId; readonly targetId?: ActorId }
  | { readonly type: 'pickup'; readonly itemId: ItemId }
  | { readonly type: 'open'; readonly cell: Cell }
  /**
   * `WndTradeItem` buy window. `steal` selects the MasterThievesArmband steal
   * button instead of the buy button; both act on the FOR_SALE heap under the
   * hero (`Shopkeeper.sellPrice` / `MasterThievesArmband.Thievery.steal`).
   */
  | { readonly type: 'buy'; readonly cell: Cell; readonly steal?: boolean }
  | { readonly type: 'sell'; readonly itemId: ItemId; readonly quantity?: number }
  | { readonly type: 'buyback'; readonly itemId: ItemId }
  | { readonly type: 'brew'; readonly recipeId: string }
  /** `Potion.SeedToPotion`: exactly three carried seeds, mixed types allowed. */
  | { readonly type: 'brew-seeds'; readonly seedTypeIds: readonly ContentId[] }
  | { readonly type: 'talk' }
  | { readonly type: 'ratmogrify'; readonly targetId: ActorId }
  | { readonly type: 'heroic-leap'; readonly cell: Cell }
  | { readonly type: 'shockwave'; readonly cell: Cell }
  | { readonly type: 'wild-magic'; readonly cell: Cell }
  | { readonly type: 'shadow-clone'; readonly cell?: Cell }
  | { readonly type: 'natures-power' }
  /** `SnipersMark.doAction`: fire the spirit bow at the marked target. */
  | { readonly type: 'snipers-mark' }
  | { readonly type: 'elemental-strike'; readonly cell: Cell }
  | { readonly type: 'trinity'; readonly form: 'body' | 'mind' | 'spirit'; readonly cell?: Cell }
  | { readonly type: 'body-form' }
  | { readonly type: 'mind-form' }
  | { readonly type: 'spirit-form' }
  | { readonly type: 'elemental-blast'; readonly cell?: Cell }
  | { readonly type: 'smoke-bomb'; readonly cell: Cell }
  | { readonly type: 'spectral-blades'; readonly cell: Cell }
  | { readonly type: 'feint'; readonly cell: Cell }
  | { readonly type: 'power-of-many'; readonly cell?: Cell }
  | { readonly type: 'endure' }
  | { readonly type: 'warp-beacon'; readonly cell: Cell }
  | { readonly type: 'warp-beacon-clear' }
  | { readonly type: 'death-mark'; readonly cell: Cell }
  | { readonly type: 'spirit-hawk'; readonly cell?: Cell }
  | { readonly type: 'challenge'; readonly cell: Cell }
  | { readonly type: 'ascended-form' }
  /** `Judgement` (Cleric T4 ascended spell). */
  | { readonly type: 'judgement' }
  /** `DivineIntervention` (Cleric T4 ascended spell). */
  | { readonly type: 'divine-intervention' }
  /** `Flash` (Cleric T4 ascended teleport). */
  | { readonly type: 'flash'; readonly cell: Cell }
  /** Tier-1 cleric spells (`ClericSpell.getSpellList(hero, 1)`). */
  | { readonly type: 'guiding-light'; readonly cell: Cell }
  | { readonly type: 'holy-weapon' }
  | { readonly type: 'holy-ward' }
  /** Paladin `Smite`: melee strike with an attached `SmiteTracker`. */
  | { readonly type: 'smite'; readonly cell: Cell }
  /** Priest tier-3 `Radiance`: Light + Illuminated damage and paralysis. */
  | { readonly type: 'radiance' }
  /** Tier-4 cleric `LifeLinkSpell`; links the hero to the powered ally. */
  | { readonly type: 'life-link' }
  /** Tier-4 cleric `BeamingRay`; teleports the powered ally and marks a target. */
  | { readonly type: 'beaming-ray'; readonly cell: Cell }
  | { readonly type: 'stasis' }
  /** Compatibility entry only: Searing Light is a talent passive, not a spell. */
  | { readonly type: 'searing-light'; readonly cell: Cell }
  | { readonly type: 'shield-of-light'; readonly cell: Cell }
  | { readonly type: 'sunray'; readonly cell: Cell }
  | { readonly type: 'cleanse' }
  | { readonly type: 'divine-sense' }
  | { readonly type: 'holy-intuition' }
  | { readonly type: 'lay-on-hands'; readonly cell: Cell }
  | { readonly type: 'aura-of-protection' }
  | { readonly type: 'holy-lance'; readonly cell: Cell }
  | { readonly type: 'mnemonic-prayer'; readonly cell: Cell }
  | { readonly type: 'bless'; readonly cell: Cell }
  | { readonly type: 'hallowed-ground'; readonly cell: Cell }
  | { readonly type: 'wall-of-light'; readonly cell: Cell }
  | { readonly type: 'ally-warp'; readonly cell: Cell }
  | { readonly type: 'cloak-stealth' }
  | { readonly type: 'talent'; readonly talentId: string }
  | { readonly type: 'equip'; readonly itemId: ItemId }
  | { readonly type: 'equip-secondary'; readonly itemId: ItemId }
  | { readonly type: 'swap-weapons' }
  | { readonly type: 'weapon-ability'; readonly cell: Cell }
  | { readonly type: 'imbue-wand'; readonly wandId: ItemId }
  | { readonly type: 'seal-transfer' }
  | { readonly type: 'berserk' }
  | { readonly type: 'freerun' }
  | { readonly type: 'monk-ability'; readonly ability: 'flurry' | 'focus' | 'dash' | 'dragon-kick' | 'meditate'; readonly cell?: Cell }
  /** `cell` supplies the CellSelector target for PotionOfDragonsBreath. */
  | { readonly type: 'drink'; readonly itemId: ItemId; readonly cell?: Cell }
  /**
   * `Item.execute(hero, action)`. Without `action` the command runs the item's
   * default action (HornOfPlenty: SNACK). Extra item actions are exposed here
   * because the Web item panel has no upstream action menu yet; EAT also maps
   * to the generic `eat` command. `prick` is ChaliceOfBlood.AC_PRICK, `feed`
   * is SandalsOfNature.AC_FEED and `root` is SandalsOfNature.AC_ROOT; only
   * `root` uses `cell` (the upstream CellSelector target).
   */
  | {
    readonly type: 'use'
    readonly itemId: ItemId
    /**
     * Upstream `Item.execute(hero, action)` name. `snack`/`eat`/`store` are
     * HornOfPlenty, `prick` ChaliceOfBlood, `feed`/`root` SandalsOfNature,
     * `read`/`add` UnstableSpellbook (AC_READ / AC_ADD), `summon`/`direct`/
     * `outfit` DriedRose, `cast`
     * EtherealChains.AC_CAST, `brew`/`energize` AlchemistsToolkit.AC_BREW /
     * AC_ENERGIZE and `scry` TalismanOfForesight.AC_SCRY. `root`, `direct`,
     * `cast` and `scry` use `cell` (the upstream CellSelector target).
     * `activate` is TimekeepersHourglass.AC_ACTIVATE (with a follow-up
     * confirmation request for stasis/freeze), `zap`/`set`/`return` are
     * LloydsBeacon.AC_ZAP/AC_SET/AC_RETURN and `insert` is
     * SkeletonKey.AC_INSERT. `zap` and `insert` use `cell`. Spell items use
     * `cast` (Spell.AC_CAST; `cell` is the TargetedSpell target) and
     * SummonElemental.AC_IMBUE uses `imbue`. `tip` is
     * Dart.AC_TIP and `clean` is TippedDart.AC_CLEAN; each opens the upstream
     * item/option selection window before any turn is spent.
     */
    readonly action?: UseItemAction
    readonly cell?: Cell
  }
  | { readonly type: 'eat'; readonly itemId: ItemId }
  | { readonly type: 'unequip'; readonly itemId: ItemId }
  | { readonly type: 'drop'; readonly itemId: ItemId }
  /**
   * `QuickSlot.setSlot` / `clearSlot`. `itemId` must be hero-owned (inventory
   * or equipped); assigning it clears the item's previous slot and the target
   * slot's previous reference. Omitting `itemId` clears the slot. No turn is
   * spent.
   */
  | { readonly type: 'quick-slot'; readonly slot: number; readonly itemId?: ItemId }
  /**
   * `Notes.CustomRecord` journal notes (`CustomNoteButton`). Creation requires
   * a non-empty title; the body may be empty. Optional links select the record
   * type in upstream constructor order: `itemId` -> SPECIFIC_ITEM,
   * `itemTypeId` -> ITEM_TYPE, `depth` -> DEPTH, otherwise TEXT. Note commands
   * never spend game time.
   */
  | { readonly type: 'note-add'; readonly title: string; readonly body: string; readonly depth?: Depth; readonly itemTypeId?: ContentId; readonly itemId?: ItemId }
  /** `CustomRecord.editText(title, desc)`: both strings are replaced. */
  | { readonly type: 'note-edit'; readonly noteId: number; readonly title: string; readonly body: string }
  /** `Notes.remove(CustomRecord)`. */
  | { readonly type: 'note-remove'; readonly noteId: number }
  /**
   * `Document.readPage`: UI-only story reads (region intros) also persist into
   * the per-save journal, mirroring the install-wide upstream Document.
   */
  | { readonly type: 'journal-read'; readonly document: string; readonly page: string }
  /** `Armor.AC_DETACH`: remove the affixed Broken Seal into the backpack. */
  | { readonly type: 'seal-detach' }
  /** `BrokenSeal.AC_AFFIX`: attach the carried seal to the equipped armor. */
  | { readonly type: 'seal-affix' }
  /** `ClassArmor.AC_TRANSFER`: move the class-armor upgrade onto another armor. */
  | { readonly type: 'class-armor-transfer' }
  /**
   * `QuickSlotButton` click: run the slot item's default action without an
   * extra turn. Items whose default action needs a cell return the structured
   * `targeting-required` error (details carry `itemId`/`action`) so the UI can
   * enter its existing targeting mode instead of choosing a target itself.
   */
  | { readonly type: 'use-quickslot'; readonly slot: number }
  | { readonly type: 'ascend'; readonly transitionId: string }
  /**
   * `Scroll.execute(AC_READ)`. `cell` is the optional `CellSelector` target for
   * Scroll of SirensSong; the Web item panel has no cell selector yet, so
   * omitting it targets the nearest visible non-ally mob.
   */
  | { readonly type: 'read'; readonly itemId: ItemId; readonly cell?: Cell }
  | { readonly type: 'descend'; readonly transitionId: string }
  | { readonly type: 'zap'; readonly itemId: ItemId; readonly cell: Cell }
  | { readonly type: 'throw'; readonly itemId: ItemId; readonly cell: Cell }
  | { readonly type: 'shoot'; readonly itemId: ItemId; readonly cell: Cell }
  | { readonly type: 'scry'; readonly itemId: ItemId; readonly cell: Cell }
  | { readonly type: 'select-item'; readonly requestId: string; readonly itemId: ItemId }
  /** `AlchemyScene` energy "+" button: `WndEnergizeItem.openItemSelector()`. */
  | { readonly type: 'energize' }
  | { readonly type: 'confirm'; readonly requestId: string; readonly option: string; readonly random?: boolean }
  | { readonly type: 'cancel'; readonly requestId: string }
)
/** Web-only test controls, never upstream player actions. */
export type DeveloperCommandPayload = (
  | { readonly type: 'dev:teleport'; readonly depth: Depth; readonly cell: Cell }
  /**
   * `restock` is a developer backdoor for `ImpShopRoom.spawnShop()`: spawning
   * the ImpShopkeeper with this flag rolls and places its FOR_SALE stock
   * instead of waiting for the unported CityBossLevel/Imp.Quest trigger.
   */
  | { readonly type: 'dev:spawn-mob'; readonly typeId: ContentId; readonly cell: Cell; readonly champion?: ChampionType; readonly restock?: boolean }
  | { readonly type: 'dev:spawn-item'; readonly typeId: ContentId; readonly cell: Cell; readonly quantity: number }
  | { readonly type: 'dev:give-item'; readonly typeId: ContentId; readonly quantity?: number; readonly level?: number; readonly charges?: number; readonly cursed?: boolean; readonly depth?: number }
  | { readonly type: 'dev:full-vision'; readonly enabled: boolean }
  | { readonly type: 'dev:invulnerable'; readonly enabled: boolean }
  | { readonly type: 'dev:heal' }
  | { readonly type: 'dev:goto-depth'; readonly depth: Depth; readonly branch?: 0 | 1 }
  | { readonly type: 'dev:set-hp'; readonly mobId: number; readonly hp: number }
  /**
   * Test-only: pin a mob in place (Rooted, passive) so probes exercise effects
   * deterministically instead of chasing a wandering target. Pair with
   * `dev:invulnerable` when the mob would otherwise hit the hero.
   */
  | { readonly type: 'dev:root-mob'; readonly mobId: number; readonly turns?: number }
  | { readonly type: 'dev:set-armor-charge'; readonly value: number }
  | { readonly type: 'dev:set-inner-energy'; readonly value: number }
  | { readonly type: 'dev:fill-waterskin' }
  | { readonly type: 'dev:damage-hero'; readonly amount: number }
)
export type CommandPayload = PlayerCommandPayload | DeveloperCommandPayload
export type GameCommand = CommandMeta & CommandPayload
/**
 * `GameScene.flash(0x80FFFFFF)`: a half-alpha white screen flash. Presentation
 * data only — it is emitted on the event whose sample plays with the flash, and
 * the renderer fades it out over `PixelScene.Fader.FADE_TIME` (1s).
 */
export const WHITE_SCREEN_FLASH = 0x80ffffff as const
/**
 * `PixelScene.shake(magnitude, duration)`: camera-shake payload carried on the
 * event that plays the effect. Magnitudes are the raw upstream call arguments
 * in world pixels (16 per tile); durations are upstream seconds. The renderer
 * applies `SPDSettings.screenShake()` and damps the offset over the duration.
 */
export interface ScreenShake {
  // Index signature keeps the payload assignable to `JsonObject` so it can ride
  // inside `event.data` next to `action`/`cell` without a cast.
  readonly [key: string]: number
  readonly magnitude: number
  readonly duration: number
}
/** `Chasm.heroLand`: `PixelScene.shake(4, 1f)`. */
export const SHAKE_PITFALL: ScreenShake = { magnitude: 4, duration: 1 }
/** `SuperNovaTracker`: `PixelScene.shake(5, 2f)`. */
export const SHAKE_SUPER_NOVA: ScreenShake = { magnitude: 5, duration: 2 }
/** `Shockwave.activate`: `PixelScene.shake(2, 0.5f)`. */
export const SHAKE_SHOCKWAVE: ScreenShake = { magnitude: 2, duration: 0.5 }
/** `Earthroot.activate`: `PixelScene.shake(1, 0.4f)` inside the hero's FOV. */
export const SHAKE_EARTHROOT: ScreenShake = { magnitude: 1, duration: 0.4 }
/** `RockfallTrap`/`GnollRockfallTrap`/`DelayedRockFall`: `PixelScene.shake(3, 0.7f)`. */
export const SHAKE_ROCKFALL: ScreenShake = { magnitude: 3, duration: 0.7 }
/** `Hero.actSearch` on a tomb: `PixelScene.shake(1, 0.5f)`. */
export const SHAKE_TOMB: ScreenShake = { magnitude: 1, duration: 0.5 }
/** `Hero.actMine` on `WALL`/`WALL_DECO`: `PixelScene.shake(0.5f, 0.5f)`. */
export const SHAKE_MINE: ScreenShake = { magnitude: 0.5, duration: 0.5 }
/** `WandOfLightning.zap` when the hero is in `affected`: `PixelScene.shake(2, 0.3f)`. */
export const SHAKE_LIGHTNING: ScreenShake = { magnitude: 2, duration: 0.3 }
/** `Hero.getCloser`/`actTransition`/`EtherealChains.chainLocation` while rooted. */
export const SHAKE_ROOTED: ScreenShake = { magnitude: 1, duration: 1 }
/** `GnollGeomancer.dash`: `PixelScene.shake(3, 0.7f)` (also its `die`). */
export const SHAKE_GEOMANCER_DASH: ScreenShake = { magnitude: 3, duration: 0.7 }
/** `GnollGeomancer.RockThrow`: a non-hero collision still shakes `0.5f, 0.5f`. */
export const SHAKE_GEOMANCER_ROCK: ScreenShake = { magnitude: 0.5, duration: 0.5 }
/** `CrystalSpire.SpikeWave`/`hits == 1` warning: `PixelScene.shake(1, 0.7f)`. */
export const SHAKE_CRYSTAL_WAVE: ScreenShake = { magnitude: 1, duration: 0.7 }
/** `CrystalSpire.hits == 3` alert and its `die`: `PixelScene.shake(3, 0.7f)`. */
export const SHAKE_CRYSTAL_ALERT: ScreenShake = { magnitude: 3, duration: 0.7 }
/** `Goo.attackProc` while pumped up: `PixelScene.shake(3, 0.2f)`. */
export const SHAKE_GOO: ScreenShake = { magnitude: 3, duration: 0.2 }
/** `DM100.zap` when the bolt hits the hero: `PixelScene.shake(2, 0.3f)`. */
export const SHAKE_DM100: ScreenShake = { magnitude: 2, duration: 0.3 }
/** `HeroicLeap` on landing: `PixelScene.shake(2, 0.5f)`. */
export const SHAKE_HEROIC_LEAP: ScreenShake = { magnitude: 2, duration: 0.5 }
/** `Entanglement.onDefend` when the glyph roots the hero's attacker: `shake(1, 0.4f)`. */
export const SHAKE_ENTANGLE: ScreenShake = { magnitude: 1, duration: 0.4 }
/** `DM300.attack` tunnelling (supercharged `getCloser`): `PixelScene.shake(5, 1f)`. */
export const SHAKE_DM300_DIG: ScreenShake = { magnitude: 5, duration: 1 }
/** `DM300Sprite.slam` (the rock-drop ability): `PixelScene.shake(3, 0.7f)`. */
export const SHAKE_DM300_ROCKS: ScreenShake = { magnitude: 3, duration: 0.7 }
/** `CavesBossLevel.seal` when DM-300 rises: `PixelScene.shake(3, 0.7f)`. */
export const SHAKE_CAVES_SEAL: ScreenShake = { magnitude: 3, duration: 0.7 }
export interface DomainEvent {
  readonly id: string
  readonly commandId: string
  readonly revision: number
  readonly time: number
  readonly type: 'move' | 'attack' | 'damage' | 'heal' | 'death' | 'item' | 'terrain' | 'level' | 'buff' | 'log' | 'open' | 'developer'
  readonly actorId: ActorId | null
  readonly targetId: ActorId | null
  readonly levelId: LevelId
  readonly from: Cell | null
  readonly to: Cell | null
  readonly data: JsonObject
}
export type ErrorCode = 'invalid-command' | 'stale-revision' | 'duplicate-command' | 'busy' | 'invalid-target' | 'unimplemented' | 'developer-disabled' | 'stale-request' | 'stale-token' | 'unsafe-save' | 'invalid-save' | 'incompatible-version' | 'replay-diverged' | 'targeting-required'
export interface GameError { readonly code: ErrorCode; readonly message: string; readonly details: JsonObject }
export type CommandResult =
  | { readonly ok: true; readonly state: WorldState; readonly events: readonly DomainEvent[] }
  | { readonly ok: false; readonly state: WorldState; readonly error: GameError }
export interface NewGameOptions {
  readonly seed: Seed
  readonly runId: string
  readonly heroClass: HeroClass
  readonly developer: boolean
  /**
   * `SPDSettings.challenges()` for this run: the `Dungeon.challenges` bit mask
   * from the hero-select challenge window. Absent means 0 (no challenges).
   * Stored as the `engine:challenges` systems component, so it survives
   * save/restore and every floor generation reads the same mask.
   */
  readonly challengesMask?: number
  /** Player-entered seed (`Dungeon.customSeedText`). */
  readonly customSeedText?: string
  /** Daily-run flag (`Dungeon.daily`): no remains interaction. */
  readonly daily?: boolean
  /** `Dungeon.dailyReplay`; only meaningful when `daily` is true. */
  readonly dailyReplay?: boolean
  /** Prior-run `bones.dat` record; consumed once when its depth is generated. */
  readonly bones?: import('./bones').BonesIncoming
  /**
   * Cross-run Journal page ids from the browser profile's `pages` set
   * (`journal-pages.ts` profile ids: `intro`, `searching`,
   * `alchemy:potions`, `sewers_guard:lost`, ...). Upstream `journal/Document`
   * page state is install-wide, so a new run starts from these FOUND pages
   * instead of an empty registry. Unknown ids are ignored; absent keeps the
   * fresh-install empty state. A loaded save always uses its own
   * `engine:journal` component and never this option.
   */
  readonly journalPages?: readonly string[]
  /** `GamesInProgress.randomizedClass`: the run started from the random-hero option. */
  readonly randomizedClass?: boolean
}
export interface SaveEnvelope {
  readonly format: typeof SAVE_FORMAT
  readonly schemaVersion: typeof CONTRACT_VERSION
  readonly upstreamCommit: typeof UPSTREAM_COMMIT
  readonly contentVersion: string
  readonly engineVersion: string
  readonly runId: string
  readonly payload: {
    readonly world: WorldState
    readonly acceptedCommandIds: readonly string[]
    readonly nextEventSequence: number
    readonly nextRequestSequence: number
    readonly nextItemSequence: number
    readonly nextLogSequence: number
  }
}
export type SaveResult = { readonly ok: true; readonly save: SaveEnvelope } | { readonly ok: false; readonly error: GameError }
export type EngineInput = { readonly kind: 'command'; readonly command: GameCommand } | { readonly kind: 'acknowledge'; readonly token: string }
export interface ReplayEntry {
  readonly sequence: number
  readonly input: EngineInput
  readonly ok: boolean
  readonly errorCode: ErrorCode | null
  readonly revision: number
  /** Canonical checkpoint encoding defined by the engine version; includes RNG/scheduler. */
  readonly stateDigest: string
}
export interface ReplayData {
  readonly format: typeof REPLAY_FORMAT
  readonly schemaVersion: typeof CONTRACT_VERSION
  readonly initialSave: SaveEnvelope
  readonly entries: readonly ReplayEntry[]
}
export type ReplayResult = { readonly ok: true; readonly state: WorldState } | { readonly ok: false; readonly entrySequence: number; readonly error: GameError }
/** Implement in src/game/engine.ts; these are signatures, not stub runtime exports. */
export interface GameEngine {
  snapshot(): WorldState
  dispatch(command: GameCommand): CommandResult
  acknowledge(token: string): CommandResult
  save(): SaveResult
  exportReplay(): ReplayData
}
export type CreateGameResult = { readonly ok: true; readonly engine: GameEngine } | { readonly ok: false; readonly error: GameError }
export interface GameEngineModule {
  createGame(options: NewGameOptions): CreateGameResult
  restoreGame(value: unknown): CreateGameResult
  replayGame(value: unknown): ReplayResult
}
