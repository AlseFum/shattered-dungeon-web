/*
 *
 * Stable content ids and upstream source-path helpers. Kept dependency-free so
 * definition tables (content-mobs.ts / content.ts) can split without cycles.
 */
import type { ContentId } from './contracts'

export const SRC = 'core/src/main/java/com/shatteredpixel/shatteredpixeldungeon'

export const MOB_IDS = {
  rat: 'mob:rat',
  /** `MobSpawner.RARE_ALTS` depth 1–5 variants. */
  albino: 'mob:albino',
  hermitCrab: 'mob:hermit-crab',
  causticSlime: 'mob:caustic-slime',
  gnoll: 'mob:gnoll',
  /** Ordinary MiningLevel combat slices; natural branch placement remains unavailable. */
  gnollGuard: 'mob:gnoll-guard',
  gnollExile: 'mob:gnoll-exile',
  gnollSapper: 'mob:gnoll-sapper',
  gnollGeomancer: 'mob:gnoll-geomancer',
  crystalGuardian: 'mob:crystal-guardian',
  crystalSpire: 'mob:crystal-spire',
  crystalWisp: 'mob:crystal-wisp',
  crab: 'mob:crab',
  swarm: 'mob:swarm',
  snake: 'mob:snake',
  slime: 'mob:slime',
  goo: 'mob:goo',
  piranha: 'mob:piranha',
  phantomPiranha: 'mob:phantom-piranha',
  mimic: 'mob:mimic',
  goldenMimic: 'mob:golden-mimic',
  ebonyMimic: 'mob:ebony-mimic',
  crystalMimic: 'mob:crystal-mimic',
  skeleton: 'mob:skeleton',
  dm100: 'mob:dm100',
  guard: 'mob:guard',
  necromancer: 'mob:necromancer',
  necroSkeleton: 'mob:necro-skeleton',
  bat: 'mob:bat',
  thief: 'mob:thief',
  bandit: 'mob:bandit',
  spectralNecromancer: 'mob:spectral-necromancer',
  wraith: 'mob:wraith',
  /** `actors/mobs/TormentedSpirit.java`, the 1/100 Wraith.spawnAt alt. */
  tormentedSpirit: 'mob:tormented-spirit',
  brute: 'mob:brute',
  shamanRed: 'mob:shaman-red',
  shamanBlue: 'mob:shaman-blue',
  shamanPurple: 'mob:shaman-purple',
  armoredBrute: 'mob:armored-brute',
  spinner: 'mob:spinner',
  dm200: 'mob:dm200',
  dm201: 'mob:dm201',
  ghoul: 'mob:ghoul',
  warlock: 'mob:warlock',
  fireElemental: 'mob:fire-elemental',
  frostElemental: 'mob:frost-elemental',
  shockElemental: 'mob:shock-elemental',
  /** `Elemental.ChaosElemental`; `Elemental.random()`'s RatSkull rare result. */
  chaosElemental: 'mob:chaos-elemental',
  monk: 'mob:monk',
  golem: 'mob:golem',
  senior: 'mob:senior',
  succubus: 'mob:succubus',
  eye: 'mob:eye',
  scorpio: 'mob:scorpio',
  acidic: 'mob:acidic',
  /** `RipperDemon`; the Halls DemonSpawner's summon. */
  ripperDemon: 'mob:ripper-demon',
  /** `DemonSpawner` (Halls 21-24 special room). */
  demonSpawner: 'mob:demon-spawner',
  tengu: 'mob:tengu',
  dm300: 'mob:dm300',
  pylon: 'mob:pylon',
  dwarfKing: 'mob:dwarf-king',
  /** `DwarfKing.DKGhoul`/`DKMonk`/`DKWarlock`/`DKGolem` nested minions. */
  dkGhoul: 'mob:dk-ghoul',
  dkMonk: 'mob:dk-monk',
  dkWarlock: 'mob:dk-warlock',
  dkGolem: 'mob:dk-golem',
  yog: 'mob:yog',
  larva: 'mob:larva',
  yogFist: 'mob:yog-fist',
  yogFistBurning: 'mob:yog-fist-burning',
  yogFistSoiled: 'mob:yog-fist-soiled',
  yogFistRotting: 'mob:yog-fist-rotting',
  yogFistRusted: 'mob:yog-fist-rusted',
  yogFistBright: 'mob:yog-fist-bright',
  yogFistDark: 'mob:yog-fist-dark',
  /** `YogDzewa.YogRipper`/`YogEye`/`YogScorpio` regular summons. */
  yogRipper: 'mob:yog-ripper',
  yogEye: 'mob:yog-eye',
  yogScorpio: 'mob:yog-scorpio',
  ward: 'mob:ward',
  guardian: 'mob:guardian',
  statue: 'mob:statue',
  /** `ArmoredStatue`: `Statue.random()`'s RatSkull-gated rare variant. */
  armoredStatue: 'mob:armored-statue',
  sentry: 'mob:sentry',
  /** `VaultSentry` (dwarven vault scanning NPC). */
  vaultSentry: 'mob:vault-sentry',
  vaultLaser: 'mob:vault-laser',
  vaultTokenDoor: 'mob:vault-token-door',
  vaultMirror: 'mob:vault-mirror',
  vaultBossElemental: 'mob:vault-boss-elemental',
  bee: 'mob:bee',
  vaultSkeleton: 'mob:vault-skeleton',
  vaultDM100: 'mob:vault-dm100',
  vaultRat: 'mob:vault-rat',
  vaultGhoul: 'mob:vault-ghoul',
  vaultGolem: 'mob:vault-golem',
  vaultDM200: 'mob:vault-dm200',
  vaultShaman: 'mob:vault-shaman',
  vaultFireElemental: 'mob:vault-fire-elemental',
  vaultFrostElemental: 'mob:vault-frost-elemental',
  vaultShockElemental: 'mob:vault-shock-elemental',
  rockGuardian: 'mob:rock-guardian',
  mirrorImage: 'mob:mirror-image',
  /** `ShadowClone.ShadowAlly`; summoned by the Rogue's Shadow Clone ability. */
  shadowAlly: 'mob:shadow-ally',
  /** `SmokeBomb.NinjaLog`; left behind by the Body Replacement talent. */
  ninjaLog: 'mob:ninja-log',
  /** `PowerOfMany.LightAlly`; summoned by the Cleric's Power of Many ability. */
  lightAlly: 'mob:light-ally',
  /** `SpiritHawk.HawkAlly`; summoned by the Huntress's Spirit Hawk ability. */
  hawkAlly: 'mob:hawk-ally',
  /** `WandOfRegrowth.Lotus`; planted by a regrowth cast with 3 charges per cast. */
  lotus: 'mob:lotus',
  /** `actors/mobs/npcs/PrismaticImage.java`; summoned by `PrismaticGuard`. */
  prismaticImage: 'mob:prismatic-image',
  roseGhost: 'mob:rose-ghost',
  shopkeeper: 'mob:shopkeeper',
  sheep: 'mob:sheep',
  /** `actors/mobs/npcs/Ghost.java`; SewerLevel.createMobs places it on depths 2-4. */
  sadGhost: 'mob:sad-ghost',
  /** `actors/mobs/FetidRat.java`, the depth-2 Sad Ghost quest enemy. */
  fetidRat: 'mob:fetid-rat',
  /** `actors/mobs/GnollTrickster.java`, the depth-3 Sad Ghost quest enemy. */
  gnollTrickster: 'mob:gnoll-trickster',
  /** `actors/mobs/GreatCrab.java`, the depth-4 Sad Ghost quest enemy. */
  greatCrab: 'mob:great-crab',
  /** `actors/mobs/npcs/Wandmaker.java`; PrisonLevel.createMobs places it on depths 7-9. */
  wandmaker: 'mob:wandmaker',
  /** `Elemental.NewbornFireElemental`, summoned by the type-2 Wandmaker ritual. */
  newbornFireElemental: 'mob:newborn-fire-elemental',
  /** `actors/mobs/RotHeart.java`, the type-3 Wandmaker quest miniboss. */
  rotHeart: 'mob:rot-heart',
  /** `actors/mobs/RotLasher.java`, the type-3 Wandmaker quest minions. */
  rotLasher: 'mob:rot-lasher',
  /** `actors/mobs/npcs/Blacksmith.java`; BlacksmithRoom places it on Caves 12-14. */
  blacksmith: 'mob:blacksmith',
  /** `actors/mobs/npcs/Imp.java`; AmbitiousImpRoom places it on City 17-19. */
  imp: 'mob:imp',
  /**
   * `actors/mobs/npcs/ImpShopkeeper.java`, the post-quest City 20 shopkeeper.
   * Registered for definition parity only: CityBossLevel/ImpShopRoom and shop
   * stock are not ported, so no generation or engine path spawns it.
   */
  impShopkeeper: 'mob:imp-shopkeeper',
} as const satisfies Record<string, ContentId>
export type MobContentId = (typeof MOB_IDS)[keyof typeof MOB_IDS]

export const ITEM_IDS = {
  ankh: 'item:ankh',
  stoneOfEnchantment: 'item:stone-of-enchantment',
  stoneOfBlink: 'item:stone-of-blink',
  stoneOfAggression: 'item:stone-of-aggression',
  stoneOfAugmentation: 'item:stone-of-augmentation',
  stoneOfBlast: 'item:stone-of-blast',
  stoneOfClairvoyance: 'item:stone-of-clairvoyance',
  stoneOfDeepSleep: 'item:stone-of-deep-sleep',
  stoneOfDetectMagic: 'item:stone-of-detect-magic',
  stoneOfFear: 'item:stone-of-fear',
  stoneOfFlock: 'item:stone-of-flock',
  stoneOfIntuition: 'item:stone-of-intuition',
  stoneOfShock: 'item:stone-of-shock',
  stylus: 'item:stylus',
  dewdrop: 'item:dewdrop',
  /** `items/Torch.java`, generated by `RegularLevel.createItems` under DARKNESS. */
  torch: 'item:torch',
  // `Plant.Seed` subclasses that appear in `Generator.Category.SEED`. These ids
  // are also the `typeId` values in plants.ts PLANT_SEEDS; only these twelve
  // are reachable from high grass and PlantsRoom.
  rotberrySeed: 'item:rotberry-seed',
  sungrassSeed: 'item:sungrass-seed',
  fadeleafSeed: 'item:fadeleaf-seed',
  icecapSeed: 'item:icecap-seed',
  firebloomSeed: 'item:firebloom-seed',
  sorrowmossSeed: 'item:sorrowmoss-seed',
  swiftthistleSeed: 'item:swiftthistle-seed',
  blindweedSeed: 'item:blindweed-seed',
  stormvineSeed: 'item:stormvine-seed',
  earthrootSeed: 'item:earthroot-seed',
  mageroyalSeed: 'item:mageroyal-seed',
  starflowerSeed: 'item:starflower-seed',
  ringOfMight: 'item:ring-of-might',
  ringOfAccuracy: 'item:ring-of-accuracy',
  ringOfEvasion: 'item:ring-of-evasion',
  ringOfEnergy: 'item:ring-of-energy',
  ringOfFuror: 'item:ring-of-furor',
  ringOfTenacity: 'item:ring-of-tenacity',
  ringOfArcana: 'item:ring-of-arcana',
  ringOfElements: 'item:ring-of-elements',
  ringOfSharpshooting: 'item:ring-of-sharpshooting',
  ringOfWealth: 'item:ring-of-wealth',
  ringOfForce: 'item:ring-of-force',
  ringOfHaste: 'item:ring-of-haste',
  wornShortsword: 'item:worn-shortsword',
  clothArmor: 'item:cloth-armor',
  leatherArmor: 'item:leather-armor',
  mailArmor: 'item:mail-armor',
  scaleArmor: 'item:scale-armor',
  plateArmor: 'item:plate-armor',
  warriorArmor: 'item:warrior-armor',
  mageArmor: 'item:mage-armor',
  rogueArmor: 'item:rogue-armor',
  huntressArmor: 'item:huntress-armor',
  duelistArmor: 'item:duelist-armor',
  clericArmor: 'item:cleric-armor',
  food: 'item:food',
  berries: 'item:berries',
  throwingStone: 'item:throwing-stone',
  brokenSeal: 'item:broken-seal',
  /** `items/quest/CorpseDust.java`, one of the three Wandmaker quest materials. */
  corpseDust: 'item:corpse-dust',
  /** `items/quest/Embers.java`, one of the three Wandmaker quest materials. */
  embers: 'item:embers',
  /** `items/quest/Pickaxe.java`, the Blacksmith quest tool/weapon. */
  pickaxe: 'item:pickaxe',
  /** `items/quest/DarkGold.java`, the ore mined for the Blacksmith quest. */
  darkGold: 'item:dark-gold',
  /** `items/quest/DwarfToken.java`, the legacy Imp quest token. */
  dwarfToken: 'item:dwarf-token',
  impStatue: 'item:imp-statue',
  escapeCrystal: 'item:escape-crystal',
  honeypot: 'item:honeypot',
  shatteredPot: 'item:shattered-pot',
  /** `items/LostBackpack.java`: the unblessed-ankh recovery item. */
  lostBackpack: 'item:lost-backpack',
  /** `items/ArcaneResin.java`, the wand-upgrade alchemy material. */
  arcaneResin: 'item:arcane-resin',
  /** `items/LiquidMetal.java`, the thrown-weapon repair alchemy material. */
  liquidMetal: 'item:liquid-metal',
  waterskin: 'item:waterskin',
  velvetPouch: 'item:velvet-pouch',
  scrollHolder: 'item:scroll-holder',
  potionBandolier: 'item:potion-bandolier',
  magicalHolster: 'item:magical-holster',
  potionOfHealing: 'item:potion-of-healing',
  potionOfInvisibility: 'item:potion-of-invisibility',
  potionOfHaste: 'item:potion-of-haste',
  potionOfExperience: 'item:potion-of-experience',
  potionOfLiquidFlame: 'item:potion-of-liquid-flame',
  potionOfFrost: 'item:potion-of-frost',
  potionOfToxicGas: 'item:potion-of-toxic-gas',
  potionOfPurity: 'item:potion-of-purity',
  potionOfCleansing: 'item:potion-of-cleansing',
  potionOfShielding: 'item:potion-of-shielding',
  potionOfCorrosiveGas: 'item:potion-of-corrosive-gas',
  potionOfDivineInspiration: 'item:potion-of-divine-inspiration',
  potionOfDragonsBreath: 'item:potion-of-dragons-breath',
  potionOfEarthenArmor: 'item:potion-of-earthen-armor',
  potionOfMagicalSight: 'item:potion-of-magical-sight',
  potionOfMastery: 'item:potion-of-mastery',
  potionOfShroudingFog: 'item:potion-of-shrouding-fog',
  potionOfSnapFreeze: 'item:potion-of-snap-freeze',
  potionOfStamina: 'item:potion-of-stamina',
  potionOfStormClouds: 'item:potion-of-storm-clouds',
  potionOfMindVision: 'item:potion-of-mind-vision',
  potionOfLevitation: 'item:potion-of-levitation',
  potionOfParalyticGas: 'item:potion-of-paralytic-gas',
  aquaBrew: 'item:aqua-brew',
  blizzardBrew: 'item:blizzard-brew',
  causticBrew: 'item:caustic-brew',
  infernalBrew: 'item:infernal-brew',
  shockingBrew: 'item:shocking-brew',
  unstableBrew: 'item:unstable-brew',
  elixirOfAquaticRejuvenation: 'item:elixir-of-aquatic-rejuvenation',
  elixirOfArcaneArmor: 'item:elixir-of-arcane-armor',
  elixirOfDragonsBlood: 'item:elixir-of-dragons-blood',
  elixirOfFeatherFall: 'item:elixir-of-feather-fall',
  elixirOfHoneyedHealing: 'item:elixir-of-honeyed-healing',
  elixirOfIcyTouch: 'item:elixir-of-icy-touch',
  elixirOfMight: 'item:elixir-of-might',
  elixirOfToxicEssence: 'item:elixir-of-toxic-essence',
  scrollOfIdentify: 'item:scroll-of-identify',
  scrollOfUpgrade: 'item:scroll-of-upgrade',
  scrollOfTerror: 'item:scroll-of-terror',
  scrollOfMirrorImage: 'item:scroll-of-mirror-image',
  scrollOfEnchantment: 'item:scroll-of-enchantment',
  scrollOfAntimagic: 'item:scroll-of-antimagic',
  scrollOfDivination: 'item:scroll-of-divination',
  scrollOfTeleportation: 'item:scroll-of-teleportation',
  scrollOfMagicMapping: 'item:scroll-of-magic-mapping',
  scrollOfRecharging: 'item:scroll-of-recharging',
  scrollOfLullaby: 'item:scroll-of-lullaby',
  scrollOfRemoveCurse: 'item:scroll-of-remove-curse',
  scrollOfRage: 'item:scroll-of-rage',
  scrollOfRetribution: 'item:scroll-of-retribution',
  scrollOfTransmutation: 'item:scroll-of-transmutation',
  scrollOfChallenge: 'item:scroll-of-challenge',
  scrollOfDread: 'item:scroll-of-dread',
  scrollOfForesight: 'item:scroll-of-foresight',
  scrollOfMetamorphosis: 'item:scroll-of-metamorphosis',
  scrollOfMysticalEnergy: 'item:scroll-of-mystical-energy',
  scrollOfPassage: 'item:scroll-of-passage',
  scrollOfPrismaticImage: 'item:scroll-of-prismatic-image',
  scrollOfPsionicBlast: 'item:scroll-of-psionic-blast',
  scrollOfSirensSong: 'item:scroll-of-sirens-song',
  potionOfStrength: 'item:potion-of-strength',
  wornKey: 'item:worn-key',
  ironKey: 'item:iron-key',
  goldenKey: 'item:golden-key',
  crystalKey: 'item:crystal-key',
  gooBlob: 'item:goo-blob',
  kingsCrown: 'item:kings-crown',
  metalShard: 'item:metal-shard',
  tengusMask: 'item:tengus-mask',
  bomb: 'item:bomb',
  doubleBomb: 'item:double-bomb',
  shrapnelBomb: 'item:shrapnel-bomb',
  firebomb: 'item:firebomb',
  frostbomb: 'item:frostbomb',
  arcaneBomb: 'item:arcane-bomb',
  flashbangBomb: 'item:flashbang-bomb',
  holyBomb: 'item:holy-bomb',
  noisemakerBomb: 'item:noisemaker-bomb',
  regrowthBomb: 'item:regrowth-bomb',
  smokeBomb: 'item:smoke-bomb',
  woollyBomb: 'item:woolly-bomb',
  mysteryMeat: 'item:mystery-meat',
  chargrilledMeat: 'item:chargrilled-meat',
  stewedMeat: 'item:stewed-meat',
  pasty: 'item:pasty',
  meatPie: 'item:meat-pie',
  blandfruit: 'item:blandfruit',
  blandChunks: 'item:bland-chunks',
  frozenCarpaccio: 'item:frozen-carpaccio',
  phantomMeat: 'item:phantom-meat',
  smallRation: 'item:small-ration',
  supplyRation: 'item:supply-ration',
  energyCrystal: 'item:energy-crystal',
  // Remains (items/remains/*): left by a previous run's hero via Bones.
  sealShard: 'item:seal-shard',
  brokenStaff: 'item:broken-staff',
  cloakScrap: 'item:cloak-scrap',
  bowFragment: 'item:bow-fragment',
  brokenHilt: 'item:broken-hilt',
  tornPage: 'item:torn-page',
  wandOfMagicMissile: 'item:wand-of-magic-missile',
  wandOfFireblast: 'item:wand-of-fireblast',
  wandOfFrost: 'item:wand-of-frost',
  wandOfLightning: 'item:wand-of-lightning',
  wandOfDisintegration: 'item:wand-of-disintegration',
  wandOfCorrosion: 'item:wand-of-corrosion',
  wandOfPrismaticLight: 'item:wand-of-prismatic-light',
  wandOfTransfusion: 'item:wand-of-transfusion',
  wandOfBlastWave: 'item:wand-of-blast-wave',
  wandOfRegrowth: 'item:wand-of-regrowth',
  wandOfCorruption: 'item:wand-of-corruption',
  wandOfWarding: 'item:wand-of-warding',
  wandOfLivingEarth: 'item:wand-of-living-earth',
  capeOfThorns: 'item:cape-of-thorns',
  talismanOfForesight: 'item:talisman-of-foresight',
  timekeepersHourglass: 'item:timekeepers-hourglass',
  lloydsBeacon: 'item:lloyds-beacon',
  skeletonKey: 'item:skeleton-key',
  /** `TimekeepersHourglass.sandBag`, the shop-only hourglass upgrade consumable. */
  sandBag: 'item:sand-bag',
  chaliceOfBlood: 'item:chalice-of-blood',
  driedRose: 'item:dried-rose',
  /** `DriedRose.Petal`: the only droppable rose upgrade, consumed on pickup. */
  driedRosePetal: 'item:dried-rose-petal',
  hornOfPlenty: 'item:horn-of-plenty',
  etherealChains: 'item:ethereal-chains',
  masterThievesArmband: 'item:master-thieves-armband',
  sandalsOfNature: 'item:sandals-of-nature',
  alchemistsToolkit: 'item:alchemists-toolkit',
  unstableSpellbook: 'item:unstable-spellbook',
  // `items/spells/*`: the eleven concrete spells of this batch (the Spell,
  // InventorySpell and TargetedSpell base classes are not items).
  alchemize: 'item:alchemize',
  beaconOfReturning: 'item:beacon-of-returning',
  vaultBeacon: 'item:vault-beacon',
  curseInfusion: 'item:curse-infusion',
  magicalInfusion: 'item:magical-infusion',
  phaseShift: 'item:phase-shift',
  reclaimTrap: 'item:reclaim-trap',
  recycle: 'item:recycle',
  summonElemental: 'item:summon-elemental',
  telekineticGrab: 'item:telekinetic-grab',
  unstableSpell: 'item:unstable-spell',
  wildEnergy: 'item:wild-energy',
  throwingKnife: 'item:throwing-knife',
  throwingSpike: 'item:throwing-spike',
  throwingSpear: 'item:throwing-spear',
  javelin: 'item:javelin',
  trident: 'item:trident',
  throwingClub: 'item:throwing-club',
  throwingHammer: 'item:throwing-hammer',
  /** `items/weapon/missiles/ForceCube.java`, MIS_T5. */
  forceCube: 'item:force-cube',
  tomahawk: 'item:tomahawk',
  heavyBoomerang: 'item:heavy-boomerang',
  kunai: 'item:kunai',
  shuriken: 'item:shuriken',
  fishingSpear: 'item:fishing-spear',
  bolas: 'item:bolas',
  // `items/weapon/missiles/darts/*.java`: Dart plus the twelve TippedDart
  // subclasses that `TippedDart.types` maps from `Generator.Category.SEED`.
  dart: 'item:dart',
  adrenalineDart: 'item:adrenaline-dart',
  blindingDart: 'item:blinding-dart',
  chillingDart: 'item:chilling-dart',
  cleansingDart: 'item:cleansing-dart',
  displacingDart: 'item:displacing-dart',
  healingDart: 'item:healing-dart',
  holyDart: 'item:holy-dart',
  incendiaryDart: 'item:incendiary-dart',
  paralyticDart: 'item:paralytic-dart',
  poisonDart: 'item:poison-dart',
  rotDart: 'item:rot-dart',
  shockingDart: 'item:shocking-dart',
  magesStaff: 'item:mages-staff',
  cloakOfShadows: 'item:cloak-of-shadows',
  spiritBow: 'item:spirit-bow',
  holyTome: 'item:holy-tome',
  cudgel: 'item:cudgel',
  gloves: 'item:gloves',
  rapier: 'item:rapier',
  dagger: 'item:dagger',
  shortsword: 'item:shortsword',
  handAxe: 'item:handaxe',
  spear: 'item:spear',
  quarterstaff: 'item:quarterstaff',
  dirk: 'item:dirk',
  sickle: 'item:sickle',
  sword: 'item:sword',
  mace: 'item:mace',
  scimitar: 'item:scimitar',
  roundShield: 'item:roundshield',
  sai: 'item:sai',
  whip: 'item:whip',
  longsword: 'item:longsword',
  battleAxe: 'item:battleaxe',
  flail: 'item:flail',
  runicBlade: 'item:runic-blade',
  assassinsBlade: 'item:assassins-blade',
  katana: 'item:katana',
  /** `items/weapon/melee/Crossbow.java`, WEP_T4. */
  crossbow: 'item:crossbow',
  greatsword: 'item:greatsword',
  warHammer: 'item:warhammer',
  glaive: 'item:glaive',
  greataxe: 'item:greataxe',
  greatshield: 'item:greatshield',
  gauntlet: 'item:gauntlet',
  warScythe: 'item:war-scythe',
  amulet: 'item:amulet',
  /** `items/quest/CeremonialCandle.java`, four of them light the type-2 ritual. */
  ceremonialCandle: 'item:ceremonial-candle',
  // `items/trinkets/*`: the 17 Generator.Category.TRINKET classes plus the
  // catalyst. Upstream trinkets are passive carried items (`Trinket extends
  // Item`), not EquipmentSlot entries.
  ratSkull: 'item:rat-skull',
  parchmentScrap: 'item:parchment-scrap',
  petrifiedSeed: 'item:petrified-seed',
  exoticCrystals: 'item:exotic-crystals',
  mossyClump: 'item:mossy-clump',
  dimensionalSundial: 'item:dimensional-sundial',
  thirteenLeafClover: 'item:thirteen-leaf-clover',
  trapMechanism: 'item:trap-mechanism',
  mimicTooth: 'item:mimic-tooth',
  wondrousResin: 'item:wondrous-resin',
  eyeOfNewt: 'item:eye-of-newt',
  saltCube: 'item:salt-cube',
  vialOfBlood: 'item:vial-of-blood',
  shardOfOblivion: 'item:shard-of-oblivion',
  chaoticCenser: 'item:chaotic-censer',
  ferretTuft: 'item:ferret-tuft',
  crackedSpyglass: 'item:cracked-spyglass',
  trinketCatalyst: 'item:trinket-catalyst',
  // `items/journal/*.java`: the guidebook plus the three `DocumentPage`
  // subclasses. RegionLorePage stores its region document in the item
  // component data, so one id covers all five variants.
  guidebook: 'item:guidebook',
  guidePage: 'item:guide-page',
  alchPage: 'item:alch-page',
  regionLorePage: 'item:region-lore-page',
} as const satisfies Record<string, ContentId>
export type ItemContentId = (typeof ITEM_IDS)[keyof typeof ITEM_IDS]

/**
 * `items/Gold.java`. Its ItemDefinition/factory live in supplemental-content.ts;
 * this is only the stable id the Generator table maps to (`item:gold`) so Gold
 * is not reported as a missing-content-id gap. It deliberately stays outside
 * ITEM_IDS: content.ts's `Record<ItemContentId, ItemDefinition>` table must not
 * require a second Gold registration.
 */
export const GOLD_ITEM_ID: ContentId = 'item:gold'

export const LEVEL_IDS = {
  last: 'level:last',
} as const satisfies Record<string, ContentId>
export type LevelContentId = (typeof LEVEL_IDS)[keyof typeof LEVEL_IDS]

const MOB_BASE_SOURCES = [
  `${SRC}/actors/mobs/Mob.java`,
  `${SRC}/actors/Char.java`,
  `${SRC}/actors/Actor.java`,
] as const

export function mobSources(relativePath: string): readonly string[] {
  return [`${SRC}/${relativePath}`, ...MOB_BASE_SOURCES]
}

/** `actors/mobs/quest/vault/*`: all activate `Mob.activateSteathGameplayBehaviour`. */
const VAULT_MOB_TYPE_IDS: ReadonlySet<string> = new Set([
  MOB_IDS.vaultSkeleton, MOB_IDS.vaultDM100, MOB_IDS.vaultRat, MOB_IDS.vaultGhoul, MOB_IDS.vaultGolem,
  MOB_IDS.vaultDM200, MOB_IDS.vaultShaman, MOB_IDS.vaultFireElemental, MOB_IDS.vaultFrostElemental, MOB_IDS.vaultShockElemental,
])

export function isVaultMobType(typeId: string): boolean {
  return VAULT_MOB_TYPE_IDS.has(typeId)
}

const ITEM_BASE_SOURCES = [
  `${SRC}/items/Item.java`,
  `${SRC}/items/EquipableItem.java`,
] as const

export function itemSources(...relativePaths: readonly string[]): readonly string[] {
  return [...relativePaths.map(path => `${SRC}/${path}`), ...ITEM_BASE_SOURCES]
}
