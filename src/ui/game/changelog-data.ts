/*
 * Changelog text ported from the pinned upstream `ui/changelist/*_Changes.java`
 * (Shattered Pixel Dungeon 57a4e06, GPL-3.0). The text is authored by Evan
 * Debenham and is kept in English upstream; only the section labels come from
 * the Chinese `scenes.changesscene.*` message bundle.
 */
export interface ChangeEntry {
  readonly title: string
  readonly body: string
}

export interface ChangeSection {
  readonly title: string
  readonly major: boolean
  readonly text: string
  readonly source: string
  readonly buttons: readonly ChangeEntry[]
}

export const CHANGELOG_SECTIONS: readonly ChangeSection[] = [
  {
    "title": "Coming Soon",
    "major": true,
    "text": "",
    "buttons": [
      {
        "title": "Overview and ETA",
        "body": "The next major update to Shattered will be v4.1.0! I expect this will be a quite small update, focusing mainly on being a followup to v4.0.0.\n\nTo be honest I'm pretty wiped after v4.0 ended up taking almost 9 dang months to release after v3.3 (6 if you want to start from the last v3.3 patch), so I'm going to be taking things a bit easy for a while and don't have a specific ETA to provide.\n\nHowever, I would like to do another update in 2026, so you'll probably hear from me in another blog post with more details in the coming months."
      },
      {
        "title": "New Items",
        "body": "In terms of new gameplay content, I expect v4.1 will focus mainly on some new additions to various item categories! I've been developing a few promising ideas on the side, and I think it's time to start implementing some of them.\n\nI've been inclined to do this since the success of the Skeleton Key, and realizing it was the first artifact I added in about 10 years!"
      },
      {
        "title": "More New Visuals",
        "body": "Now that the in-game art overhaul project has started that will also be a focus moving forward. I can't give any guarantees, especially as the work is dependant on artists who have other projects too, but v4.1 will definitely include various new artwork. In particular I'd like to focus on general environment art, treasure rooms, and various equipment item sprites."
      },
      {
        "title": "Misc. Changes",
        "body": "And of course, I expect v4.1 will include lots of little fixes an adjustments. All of the new content in v4.0 will likely get some adjustments in patches, but there will be larger changes to it that will need to be done in v4.1 instead."
      },
      {
        "title": "iOS 13 & 14 end of support",
        "body": "Unfortunately, due to a new requirement by Apple, v4.0.0 was the the last version of Shattered compatible with iOS 12.\n\niOS 13 and 14 support will also have to be dropped soon due to the same requirements, likely v4.1 and any immediate patches will be the last update for those devices."
      }
    ],
    "source": "v4_X_Changes"
  },
  {
    "title": "v4.0",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v4_X_Changes"
  },
  {
    "title": "v4.0.2",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed the following bugs:\n**Caused by v4.0.1:**\n**-** Crystal enchantment having lower durability than intended at melee weapon levels above +6\n(it got VERY low around +10 and higher, it should now correctly cap at 30 avg uses at +6, sorry!)\n\n**Caused by v4.0.0:**\n**-** Traps appearing over carpet in rare cases\n**-** Further crashes when loading during vault boss fight\n**-** Various rare crash bugs\n\n**Existed Prior to v4.0:**\n**-** Metamorphed weapon recharging talent not applying its bonus damage correctly\n**-** Kunai and Knives not benefitting from projectile momentum when surprise attacking\n**-** Cursed wands of warding being limited by ward spawning rules, despite not spawning wards"
      }
    ],
    "source": "v4_X_Changes"
  },
  {
    "title": "v4.0.1",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Enchantment Balance Changes",
        "body": "**Crystal** weapons are weak overall currently, so I'm giving them some major buffs, especially at lower levels:\n**-** Crystal damage bonus up to +33% from +25%\n**-** Avg uses until breaking up to 50 at +0, from 33\n**-** Uses until breaking steadily scale down with level, capping at 30 at +6\n**-** The crystal bow specifically always has 50 avg uses\n\nCrystal thrown weapons specifically are also getting a nerf:\n**-** Max uses until breaking for crystal thrown weapons down to 30, from 50.\n\nAlso, three other enchantments are getting smaller boosts:\n**- Eldritch** base proc chance up to 25% from 20%\n**- Blooming** base avg grass created up to 1.5 from 1\n**- Corrupting** base proc chance up to 25% from 20%"
      },
      {
        "title": "Vault Balance Changes",
        "body": "I'm making some changes aimed at improving clarity and giving players a little more space to get their bearings as the quest starts:\n\n**-** Overhauled visuals for 'hearing' enemies outside of your view in the vault. These visuals are now much clearer, show the type of enemy, and reveal unseen tiles.\n**-** Added an extra potion of healing to the vault that spawns near the entrance.\n**-** Rooms near the entrance now cannot contain caves+ enemies that are awake.\n\nI've also softened up three standard hazard rooms:\n**-** Slowed down the scanning speed of the sentry in the circular scan room.\n**-** Reduced the frequency of zaps in the room with many semi-random laser sentries.\n**-** Room of alternating fire traps now has a 1-tile safe border.\n"
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "**-** Added new visuals for the doors in the final vault room\n**-** Vault boss now plays sfx when swapping forms\n**-** Darkened new 'investigating' thought bubble to make it more distinct from 'hunting'\n\n**-** Slightly darkened the highlights on new runestone visuals\n**-** Improved visuals on crystal spire when it becomes damaged\n**-** Traps which cannot spawn in hallways now also can't spawn adjacent to each other\n**-** Removed (hopefully) unnecessary permissions from the Android version"
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed the following bugs:\n**Caused by v4.0:**\n**-** Incoming DOT display not showing correctly in specific cases\n**-** Vault boss being able to spawn on top of characters\n**-** Vault boss shocking form using direct attack more often than intended, and environment attack less often than intended\n**-** Beacon of Returning being usable to return to the vault in specific cases\n**-** Various rare crash bugs\n**-** Various minor visual & textual errors\n\n**Existed Prior to v4.0:**\n**-** Left stick controller inputs being eaten in various cases\n**-** Chalice death chance display being slightly incorrect in some cases\n**-** Scroll of retribution from unstable spellbook not triggering artifact-effects (such as priest illuminate trigger) on enemies\n**-** Rat skull affecting levelgen in very specific cases"
      }
    ],
    "source": "v4_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Dev Commentary",
        "body": "**-** Released September 9th, 2026\n**-** 281 days after v3.3.0 (175 days after v3.3.8)\n\nDev commentary will be added here in the future."
      },
      {
        "title": "New City Quest",
        "body": "**The Ambitious Imp's quest has been totally redone, into easily the largest quest yet!**\n\nThe Imp now tasks you with raiding an ancient dwarven vault, filled with hazards and loot! Be careful though, as you won't be able to take your gear with you! The quest includes:\n\n**-** A massive new sub-region roughly the size of three dungeon floors, featuring over 20 new room types!\n**-** Three new static hazards that are integrated into ~10 of the new rooms!\n**-** New variants of enemies ranging from the prisons to the city!\n**-** An entire second progression experience, with easy low tier loot and well-defended high tier loot!\n**-** A new boss that's specially designed to test the skills of vault plunderers!\n\nOf course, adventurers need a suitable reward ;). If you're successful in the vault, the Imp will let you take **a single item out with you!** Many items in the vault are at a similar power level to his classic reward of a highly upgraded ring, but you'll get a much bigger variety of choice. He'll also continue to set up shop later as usual."
      },
      {
        "title": "New Environment Visuals!",
        "body": "**After almost two years since I initially teased it, the first wave of visual improvements to Shattered's in-game pixel art are finally here!**\n\nLots of dungeon environments have been improved or given new details by **Aleksandar Komitov**! This time around there's one important universal change and then a focus on the city region and quest rooms:\n\n**-** There is now shadowing where walls meet floor.\n**-** The City now has a new kind of special floor tile.\n**-** Carpets are now a custom visual that can be applied on top of regular tiles anywhere! They are currently only used in the dwarven city.\n**-** Enhanced visuals at the city entrance and exit.\n**-** Overhauled visuals for the caves quest & blacksmith.\n**-** Overhauled Mass Grave and Ritual rooms from the prison quest.\n**-** Improvements to sewer barrels, barricades, and city flaming pedestals.\n\nI expect to continue releasing waves of new art and tweaks each major update for the foreseeable future, **please let me know what you think!**"
      },
      {
        "title": "New Consumable Item Sprites!",
        "body": "**After almost two years since I initially teased it, the first wave of visual improvements to Shattered's in-game pixel art are finally here!**\n\nMost of Shattered's consumable items have been given overhauled sprites by **PumpkinVolt**! This time around we focused on consumable items, and some items directly related to those consumables. The following sprites have been redone:\n\n**-** Seeds, darts, potions, & elixirs/brews\n**-** Runestones, scrolls, & spell items\n**-** Dewdrops & petrified seed (related to seeds)\n**-** Liquid metal & blood vial (related to potions)\n**-** Energy crystals & exotic crystals (related to spells)\n**-** Dwarf Tokens & other new quest items\n\nI expect to continue releasing waves of new art and tweaks each major update for the foreseeable future, **please let me know what you think!**"
      },
      {
        "title": "New Enchantments!",
        "body": "**Four new enchantments and two new curses** have been added for weapons! Long-time players will recognize several of these as reworked enchantments that were previously removed years ago.\n\n**- Venomous** is a returning common enchant that can apply stacking poison on a delay.\n**- Vorpal** is a returning uncommon enchant that can convert damage into non-stacking bleed.\n**- Eldritch** is a returning uncommon enchant that can apply fear to all nearby enemies except your primary target.\n**- Crystal** is a new rare enchant that boosts damage, but requires you to work around limited durability.\n**- Pressurized** is a new curse that can create a geyser of water, pushing both you and enemies away.\n**- Wondrous** is a new curse that can trigger random cursed wand effects."
      },
      {
        "title": "Swarm Intelligence Overhaul",
        "body": "The swarm intelligence challenge is getting adjustments to improve counterplay and consistency.\n\nPrior to v4.0 swarm triggered with a static 8 tiles of range only when an enemy initially noticed you. Experienced players found a bunch of ways to avoid triggering the effect entirely though.\n\nThe challenge is being adjusted to now trigger constantly whenever an enemy sees you, but with a range of only 2 tiles that increases up to 12 over time. Breaking sight in any way, even for a moment, resets this range. This way tricksy gameplay is still rewarded, but in a way that's more visible and easy to access.\n\nA visual buff has also been added that shows you the current alert range."
      },
      {
        "title": "New Enemy AI",
        "body": "As part of the new vault quest, I've added a separate style of enemy behaviour that's meant to work with stealth gameplay! Enemies using this AI mode have these differences:\n\n**-** Nearby enemy movement can be seen through walls.\n**- Sleeping** enemies have reduced detection range.\n**- Wandering** enemies patrol pre-set routes and have a sharply reduced detection range behind themselves if they are moving.\n**- Investigating** is a new AI state that exists between wandering/sleeping and attacking. Investigating enemies will move toward you, but don't attack until they detect you again. Investigating enemies can lose sight of the player easily, so ducking behind doors or corners is very effective.\n**-** If an enemy is attacked, they skip investigating and immediately start retaliating, just like normal.\n\nCurrently this new AI mode is only used in the new vault quest, all other enemies in the dungeon should be unchanged."
      }
    ],
    "source": "v4_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Existing Enchant Changes",
        "body": "With new enchantments being added, I've also taken the opportunity to improve on some quirks relating to existing enchants:\n\n**- Kinetic** conserved damage is no longer lost (but still isn't increased) if the hit from kinetic is cancelled due to the enemy first dying to another on-hit effect (e.g. smite)\n**- Corrupting** can now apply if ANY part of the corrupting hit kills (e.g. smite), not just the hit from the corrupting weapon itself.\n**- Grim** now triggers more consistently if extra damage (e.g. smite, holy weapon) applies before the hit from the grim weapon itself."
      },
      {
        "title": "Changes Screen Adjustments",
        "body": "With another major release coming to Shattered, I've decided to look back and make a few adjustments to spruce up the changes screen.\n\n**-** Changes screen is now split into post-release (v1.0+) and pre-release (v0.9.3-), this gives enough space for tabs for each major version (with v0.5 and older still grouped together)\n**-** Change screen icons now use historical visuals that are accurate to the update being covered. I felt this change was especially important now that we're starting a big in-game art expansion.\n**-** Added change history for the original Pixel Dungeon at the end of the list. This includes original comments made by Watabou for each update!"
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "**Highlights:**\n**-** Health bars now visually darken to show the total amount of incoming damage over time\n**-** Targeted cell VFX for incoming enemy attacks now persist until the attack occurs\n**-** Added better support for 3rd party Android appstores that handle updates themselves\n**-** Various internal code improvements to music playback, should reduce stuttering/glitching\n**-** Defeating the caves quest boss now shows a 'boss beaten' slain\n**-** Made UI/UX improvements to stone of augmentation\n**-** Lowered the ( and ) symbols in pixel font for better consistency with regular fonts. Makes for better text emotes too ;)\n\n**Other:**\n**-** Updated credits based on new artist contributions\n**-** Alchemy and well water VFX are now visible in the fog of war\n**-** Items are now pushed out of doors that become locked by bosses\n**-** Dropped support for savegames prior to v3.1.1 \n**-** Performance improvements to blue 'checked cell' visuals, red targeted cell indicators, and skeleton key spectral walls.\n**-** Updated various code dependencies"
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed the following bugs:\n**Highlights:**\n**-** Cases where necromancer skeleton visuals could become desynced from their actual location\n**-** Specific cases where generating extra artifacts (e.g. via wealth farming) could affect ring generation in later depths.\n**-** Blood vial causing healing effects to stack when they shouldn't\n**-** Mossy clump changing level shape for runs on the same seed"
      }
    ],
    "source": "v4_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.buffs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Item Buffs",
        "body": "While v4.0 is mainly focused on new content, there are a few balance changes I'm making as well. Several items are getting some boosts:\n\n**- Force Cube** base damage up to 10-30 from 10-25\n\n**- Footwear of Nature** charge speed scaling with level increased, up to +50% at +10\n**- Dried Rose** ghost HP up to 40+10*lvl, from 20+8*lvl, and ghost damage now scales with strength, just like the hero\n**- Master Thieves' Armband** charge speed now scales with level, up to +50% at +10\n\n**- Exotic Crystals** conversion chance up to 20% per level, from 12.5%\n**- Chaotic Censer** is now much more likely to spew gasses that actually harm the enemy"
      },
      {
        "title": "Talent/Ability Buffs",
        "body": "A couple of abilities/talents are also getting buffs:\n\n**- Combo Strike** Duelist ability now grants 15 turns of duration on-kill, just like Gladiator's combo\n**- Feint** armor ability base cost decreased to 35 from 50 (cost swapped with challenge)"
      }
    ],
    "source": "v4_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.nerfs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Item Nerfs",
        "body": "A few items were also showing as quite strong and are getting scaled back a bit.\n\nMost notably, I'm returning runestones of aggression back to their pre-v1.0 behaviour vs. bosses. In retrospect, while I do want them to be usable to redirect aggression during boss fights, letting them apply directly to bosses was a mistake. You can still use aggro stones on boss minions to take aggression off yourself during boss fights, and everything ganging up on one minion is a more suitable scaled-back version of the scroll of rage effect.\n\n**- Stone of Aggression** can no longer be directly applied to bosses\n**- Ring of Haste** speed boost per level down to +15%, from +17.5%\n**- Spyglass** downside made more significant, bonus item opacity down to 10% from 15%"
      },
      {
        "title": "Talent/Ability Nerfs",
        "body": "A few targeted nerfs/adjustments to hero abilities or talents. Some of these are general and some are aimed at preventing cheese in the early stages of the new quest:\n\nThese changes are general (although barkskin was also far too strong in the vault):\n**- Barkskin** talent no longer triggers from furrowed grass, but does now trigger from plants\n**- Barkskin** talent amount per level reduced to 33% of hero level, from 50%\n**- Challenge** armor ability base cost increased to 50 from 35 (cost swapped with feint)\n\nThese adjustments are aimed at the new vault area specifically:\n**- Hold Fast** talent now requires the Warrior's seal, or has a cap based on worn armor if used by other heroes\n**- Monk** no longer retains energy over revives or entry into the vault"
      }
    ],
    "source": "v4_X_Changes"
  },
  {
    "title": "v3.3",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v3_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Dev Commentary",
        "body": "**-** Released December 4th, 2025\n**-** 122 days after v3.2.0 (66 days after v3.2.5)\n\nDev commentary will be added here in the future."
      },
      {
        "title": "Initial Imp Quest Tester Area",
        "body": "**While v3.3 does not include the new quest, it does include a tester area for it, similar to the tester area that existed before the new caves quest!**\n\nThis tester area can be accessed from a new room that spawns in the city, this room also contains the Imp who gives his old quest. Simply walk onto the large vault entrance to be offered a teleport into the new area.\n\nThis tester area was expanded over Jan-March in several patches to v3.3, with the most notable improvements being:\n**v3.3.4:** Tester area is now levelgen-based instead of hard-coded\n**v3.3.5:** Added static hazards and new rooms\n**v3.3.6:** Added 'vault rat' tester enemies with new AI and more rooms\n**v3.3.7:** Added treasure rooms and significantly improved all aspects of level generation"
      },
      {
        "title": "New Artifact and Trinket!",
        "body": "**Two new equipment items have been added to the game!**\n\nThe **Skeleton Key** is a new Artifact that grants the player new ways to control the dungeon environment! It can be used to open almost any lock in the dungeon, lock doors that weren't previously locked, and create temporary magical walls! The existing skeleton key item (dropped by Goo) has been renamed to 'worn key',\n\nThe **Cracked Spyglass** is a new Trinket that's a sort of milder version of the Mimic's Tooth. It generates extra items in the dungeon, but those items are very hard to see, so keep your eyes peeled!"
      },
      {
        "title": "Randomize Options",
        "body": "**It's now possible to play runs with randomly selected game options!**\n\nThis includes a random class and challenges (optionally) in hero select, and random talents, subclass, and armor ability within the game! This add some replayability for experienced players, or just another option for people who aren't sure about what they want.\n\nThere's also a **new badge** to earn! To get it you need to win a run with a random hero, talents, subclass, and armor ability."
      }
    ],
    "source": "v3_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Hostile Champions and Albino Rats",
        "body": "I'm making a few early game tweaks, mainly meant at smoothing out difficulty spikes caused by hostile champions and floor 1 albino rats. In exchange though, the hostile champs challenge is getting a bit harsher later in the game.\n\n**Hostile Champions:**\n**-** The following enemies can no longer spawn as champions: Crabs on F3, Thieves on F4, Guards on F7, and Bats on F9.\n**-** Champion enemy spawn rate now scales up to 1/6 as dungeon depth increases, instead of always being 1/8.\n\n**Albino Rats:**\n**-** HP down to 12 from 15\n**-** Bleed damage now always starts at 2-3 if the rat did damage, instead of being based on damage dealt. This means it no longer benefits excessively from bonus damage effects."
      },
      {
        "title": "Chalice of Blood Upgrading",
        "body": "The Chalice of Blood has received significant changes to how its upgrade mechanics work. Previously the player was given no direct info about the damage it would deal when upgraded, which led to most people just looking the numbers up on the internet.\n\nThe player is now told the damage the chalice will deal, but the chalice deals a range of ~83% to ~117% of its current static damage. The player is told the exact % chance this damage has of killing them before damage-reducing effects are considered.\n\nAdditionally, damage from the chalice is now reduced by ALL damage-reducing effects, instead of just ones that apply to physical damage."
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "**Highlights:**\n**-** The 4th trinket option is no longer hidden until selected.\n**-** Damage-dealing Cleric spells (holy lance, most notably) now disqualify for the \"No Weapons in His Presence\" badge.\n**-** Hitting an enemy no longer resets Gladiator's combo time down to 5 if it was above 5 already.\n**-** Hero movespeed is now calculated based on the terrain the hero is moving toward, not moving from.\n\n**Levels:**\n**-** Slightly tweaked gold generation in the caves quest. The player now always must find 1/2 secret rooms to reach 40 gold. This eliminates cases where the player had to find 1/1 or 2/2 secret rooms, which could be excessively frustrating.\n**-** Gardens and magic well rooms are now locked and require an iron key.\n**-** Large or giant sewer pipe rooms with only two doors now lay themselves out with a 3rd phantom door to ensure they aren't overly tiny."
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed the following bugs:\n**Highlights:**\n**-** Freezes caused by enemies dying to DOT effects while thrown weapons were attached to them\n**-** Exploits that could result in certain Imp shop items being free\n**-** Rare cases where thrown weapons would not disintegrate when they should\n\n**Characters:**\n**-** Cleric's holy ward not applying to damage from bone explosions or Chalice of Blood\n**-** Characters being able to wander into the entryway of toxic gas rooms\n**-** Monk not gaining energy back if she kills with an ability while at full energy\n**-** Mimics being susceptible to surprise attacks after they surprise the hero\n**-** DM-200s and Golems not switching from targets they can't reach\n**-** DM-300 still sometimes using abilities right out of supercharge\n**-** DM-300's gas shot dealing damage instantly in specific situations\n**-** Demon Spawners not being recorded as alive in very specific cases"
      }
    ],
    "source": "v3_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.buffs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Thrown Weapon Talents",
        "body": "A lot more data has come in after v3.2 increased thrown weapon usage, and there's room to buff up some of the changed talents after that update:\n\n**- Projectile Momentum** bonus damage nerf reverted, damage bonus up to 15/30/45% at +1/2/3, from 10/20/30% at +1/2/3\n\n**- Durable Projectiles** nerf reverted, bonus durability up to +50%/+75% at +1/+2, from +33%/+50% at +1/+2\n**- Point Blank Shot** Accuracy boost up to +25/50/75% at +1/2/3, from +20/40/60% at +1/2/3"
      },
      {
        "title": "Thrown Weapon Buffs",
        "body": "Thrown weapons are mostly in a pretty good place balance-wise since the patches to v3.2, but I'm making two targeted buffs regardless:\n\n**- Telekinetic Grab** is now cast instantly if the only items it picks up can be instantly collected (i.e. throwing clubs and throwing hammers)\n**- Tomahawk** bleed now has its own damage range, instead of being directly tied to damage dealt. Bleed amount increased by ~20% on average."
      }
    ],
    "source": "v3_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.nerfs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Bolas and Boomerangs",
        "body": "There are also a few targeted nerfs to specific thrown weapons:\n\n**Bolas** continue to do really well despite their nerfs in v3.2. Clearly the cripple effect they have is almost worth it on its own, so I'm scaling back the damage further:\n**- Bolas** base damage down to 4-9 from 6-9, damage scaling down to 0-2 from 1-2.\n\n**Boomerangs** also continue to do extremely well, especially for the Huntress. I'm holding off on larger changes here for now, but in general it seems like the circle back effect is so strong because of how dependant thrown weapons can be on the telekinetic grab spell.\n**- Boomerang** circle back delay increased to 5 turns from 4."
      }
    ],
    "source": "v3_X_Changes"
  },
  {
    "title": "v3.2",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v3_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Dev Commentary",
        "body": "**-** Released August 4th, 2025\n**-** 63 days after v3.1.0\n\nDev commentary will be added here in the future."
      },
      {
        "title": "Thrown Weapon Sets",
        "body": "**Thrown weapons have been majorly overhauled to be more worthwhile to upgrade!**\n\n**-** Thrown weapons now spawn in sets of three, sets do not mix.\n**-** Thrown weapon base durability increased to 3x5/8/12, from 2x5/10/15.\n**-** Sets are upgraded as a unit (all 3), and upgrading fully repairs the set.\n**-** Upgrades now boost durability by 1.5x, down from 3x.\n**-** Thrown weapon default damage scaling per upgrade reduced to 1-tier, down from 2-tier.\n**-** Sets can be enchanted, cursed, augmented, unidentified, etc.\n**-** Sets can spawn with natural upgrades, enchants, or curses.\n**-** Liquid Metal functionality has been significantly changed to work with these new set mechanics.\n**-** A few special rooms now have a chance to spawn higher value thrown weapon sets.\n\nNote that darts are not affected by these changes, they effectively all belong to the same set and still cannot be upgraded."
      },
      {
        "title": "New Title Background and Text Banners!",
        "body": "(v3.2.4) **Shattered Pixel Dungeon has a new title screen background, with art by Aleksandar Komitov!**\n\nThis new background is meant to both extend the classis archs, and tie the title screens more directly to the region splash arts! It features randomly selected floating fully rendered chunks of dungeon in front of an arch back-layer.\n\nCurrently the background most strongly ties into the sewers region, but we have plans to add more variants in the future, one for each dungeon region!\n\n**New visuals have also been added for the 'boss slain' and 'game over' text banners!** They should now match the newer text visuals in the title screen. This also includes some detail adjustments such as centering the sword in 'boss slain' vertically instead of horizontally."
      },
      {
        "title": "Hit and Miss Icons",
        "body": "**Pretty much every effect that changes accuracy or evasion now has an icon that shows up when that effect is the reason an attack hit or missed!**\n\nThis is an extension of the green bow icon that was used to make the Ferret Tuft's evasion boost more visible in v3.1. It should make it much easier to tell how much of a difference various buffs/debuffs are making to hit chance.\n\nThere are 12 different hit icons and 11 miss icons in total."
      }
    ],
    "source": "v3_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Interface Changes",
        "body": "**Shattered's menu screens** (v3.2.2) **and in-game UI** (v3.2.4) **now render in true fullscreen on most mobile devices!**\n\nThe status bar at the top of the in-game UI has been modified to work around small and medium sized hole punches and rounded corners on modern displays! This includes the dynamic island on modern iPhones. Thanks to these adjustments it's now possible for the UI to move up and for the game to display in true fullscreen during gameplay! Devices with larger cutouts like full-sized notches will unfortunately still have a dark bar on the top, as there isn't room for the UI.\n\nThis also comes with a few other benefits for all mobile players. The XP bar has been moved and is now much more visible, and the hero buff bar now supports two rows, rather than compressing as heavily when there are many buffs at once."
      },
      {
        "title": "Survivalist's Intuition",
        "body": "Now that thrown weapons can be identified, there is design space for the Huntress to have a non-generic identification talent:\n\n**- Survivalist's Intuition** now lets the Huntress ID thrown weapons at 3x speed at +1 or on-use at +2. Previously it increased ID speed of all items by 1.75x at +1 or 2.5x at +2."
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "**Highlights:**\n**-** Blacksmith's smith option now offers a thrown weapon in addition to 2 melee weapons and an armor\n**-** Thrown weapons (including the bow) now always have a throw delay of 1 turn if they aren't aimed at a target\n**-** Ascension challenge now always notifies the player the first time the amulet's curse is weakened\n**-** Characters that are immune to the wand of lightning no longer reduce its overall damage if it arcs though them\n**-** Chaotic Censer no longer aims at passive enemies\n**-** Added a new language: Swedish!\n\n**Thrown Weapons:**\n**-** Augmentation now affects thrown weapon durability based on how it affects attack speed\n**-** Projecting enchant can now stack on thrown weapons, giving more reach\n**-** Explosive curse now consumes uses on thrown weapons when it triggers\n**-** Friendly curse now sets weapon damage to 0 if charmed by that enemy"
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed the following bugs:\n**Gameplay:**\n**-** Cases where sacrificial fire would not apply just after a character steps into it\n**-** Rogue's inscribed stealth talent not properly triggering from some unstable spell effects\n**-** Rare cases where hero could not regen more than 1hp/turn when they should\n**-** Distortion traps always generating mimics when choosing to generate an uncommon enemy\n**-** Cleric's body form enchantment/glyph effect also applying to some enemies\n\n**Misc:**\n**-** Cases where status text would stack on itself incorrectly\n**-** Language selection menu using the wrong name for Indonesian\n**-** Minor visual and textual bugs"
      }
    ],
    "source": "v3_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.buffs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Thrown Weapon Buffs",
        "body": "Some talents that interact with thrown weapons are getting buffs as part of the thrown weapon changes:\n**- Projectile Momentum** accuracy boost up substantially, to +50/100/150% at +1/2/3, from +20/40/60% at +1/2/3.\n**- Shared Enchantments** no longer prevents multiple enchantment triggers. Both enchants can now trigger if the thrown weapon and the Huntress' bow are both enchanted.\n\n**v3.2.1:**\n**- Throwing Clubs and Hammers** have a new upside: they can now be picked up from the ground instantly!\n**- Kunai** base durability up to 8 from 5.\n**- Force Cube** base damage up to 5-25 from 5-20"
      },
      {
        "title": "Cleric & Priest Buffs",
        "body": "Firstly, a quick buff to the Cleric's worst performing T2 spell:\n**- Divine Sense** duration up to 50 turns from 30.\n\nI'm also making some changes to improve the Priest's synergy with their various spell effects. Hopefully this will help the subclass compete a bit more with Paladin, who already gets great synergy thanks to all spells extending holy weapon and ward:\n**- Guiding Light** free use cooldown down to 50 turns from 100.\n**- Illuminate** is now inflicted on directly targeted enemies by all spells."
      },
      {
        "title": "Warrior & Gladiator Buffs",
        "body": "Firstly, I'm making a change to the Warrior in general, to improve tactical flexibility and to make the Hold Fast talent more interesting:\n**- Hold Fast** now slows the decay of combo and shielding buffs by 33/67/100% at +1/2/3. This includes the broken seal shield and Berserker's enrage shield!\n\nNext, the Gladiator was weakened a bit after v3.1's Warrior changes, so I'm giving him some more combo flexibility to compensate:\n**- Combo** now lasts for 15 turns after killing an enemy.\n**- Cleave** combo duration boost increased to 30/45/60 turns at +1/2/3, from 15/30/45 turns."
      },
      {
        "title": "Battlemage Buffs/Changes",
        "body": "Some Battlemage staff on-hit effects have been changed to be more interesting and more powerful. Most notably this removes three effects that were previously just copies of enchantments:\n\n**- Staff of Fireblast** effect reworked, now has a chance to explode away flames, dealing damage to enemies.\n**- Staff of Lightning** effect reworked, now has a chance to charge the Mage, granting lightning immunity and extra arcing reach.\n**- Staff of Blast Wave** effect reworked, now consumes paralysis to deal big bonus damage.\n**- Staff of Warding** mildly changed, now heals level 2 and 3 wards in addition to sentries.\n\n**-** (v3.2.1) **Blast Wave** knockback at sides of explosion up very slightly, which should make it a bit easier to knock enemies to the side and into walls."
      }
    ],
    "source": "v3_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.nerfs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Thrown Weapon Nerfs",
        "body": "Various thrown weapons are getting targeted nerfs, mainly focused around compensating for lower durability weapons now effectively having +50% base uses, or certain weapons now being much more spammable.\n\n**- Shuriken** instant-throw condition changed to a simple 20 turn cooldown\n**- Kunai** base damage down to 6-12 from 6-15\n**- Bolas** damage scaling down to 1-2 from 1-3\n**- Heavy Boomerang** durability down to 5 from 8\n**- Tomahawk** damage scaling down to 1-3 from 1-4\n**- Tomahawk** bleed % down to 33% from 60%, but it is now a separate roll that ignores enemy armor\n\n**v3.2.1:**\n**- Bolas** cripple duration down to 5 from 10\n**- Heavy Boomerang** damage scaling down to 1-3 from 1-4\n**- Heavy Boomerang** circle back delay up to 4 from 3. This should make them a bit less spammable."
      },
      {
        "title": "Thrown Weapon Talent Nerfs",
        "body": "Some talents are also getting nerfed as part of the thrown weapon changes:\n\n**- Projectile Momentum** damage boost down to +10/20/30% at +1/2/3, from +15/30/45% at +1/2/3\n\n**- Durable Projectiles** durability boost down to +33%/+50% at +1/+2, from +50%/+75% at +1/+2\n**- Shared Upgrades** slightly reworked, now grants a flat +16.67% damage boost and +1 duration per thrown weapon level, but caps at +33/67/100% damage and +2/4/6 duration at talent level 1/2/3."
      },
      {
        "title": "Berserker Nerfs",
        "body": "The Berserker is doing quite well after v3.1, given that the new shield naturally synergizes with him. I'm scaling back the base subclass power a bit to compensate:\n\n**-** Rate of rage gain and loss reduced by 25%\n**-** Base enrage shield reduced to 8+2*lvl from 10+2*lvl (the armor's level)"
      }
    ],
    "source": "v3_X_Changes"
  },
  {
    "title": "v3.1",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v3_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Dev Commentary",
        "body": "**-** Released June 2nd, 2025\n**-** 95 days after v3.0.0\n\nDev commentary will be added here in the future"
      },
      {
        "title": "Warrior Mini Rework",
        "body": "**The Warrior has had a mini overhaul to his broken seal ability, and new visuals for his splash art and broken seal!**\n\nThe seal's shielding now triggers in bursts with a cooldown, when the Warrior is below 50% HP. It should feel more impactful and interactive while still being easy to use for new players.\n\nThe Warrior's new splash art is once again done by Aleksandar Komitov. The original Warrior splash was the first one Aleks did, and so this remake is the most significant of the hero splash art changes. Aleks was keen to make corrections to armor design and proportions to bring the splash up to his current standards."
      },
      {
        "title": "New Rooms and Terrain Types",
        "body": "This update includes an **expansion to the dungeon's standard rooms!**\n\n**- New decorative terrain** has been added to each region, largely inspired by details from the region splash arts. \n**- 5 new standard rooms** have been added that use these new terrain objects, one per region.\n**- 8 existing standard rooms** have been modified to use the new terrain objects.\n**- 10 new entrance/exit variants** of standard rooms have been added as well. two per region.\n**- Boss Arenas** also use these new terrain types in a few places\n**- Plain empty rooms** no longer spawn normally."
      },
      {
        "title": "Ferret Tuft",
        "body": "**A new trinket has been added to the game!**\n\nThe **Ferret Tuft** is a simpler evasion-boosting trinket with more of a cute aesthetic. It's a little reference to a favourite lime ferret.\n\nChoosing and upgrading the trinket will cause all characters to gain evasion, including enemies! That might sound like a mixed bag, but keep in mind that there are lots of ways to counter enemy evasion."
      },
      {
        "title": "New Badges",
        "body": "v3.1 also includes **four new badges**, each themed around a specific challenge:\n\n**- Safety Hazard** is a gold-tier badge that requires using terrain against enemies\n**- So Many Colors** is a platinum-tier badge that requires having a bunch of buffs/debuffs at once\n**- Pacifist Ascent** is a diamond-tier badge that require surviving an ascension without any enemy kills.\n**- Taking the Mick** is a diamond-tier badge that requires defeating the final boss with a VERY high level pickaxe\n\nI've also reduced the difficulty of the **Big Game Hunter** badge. It now requires discovering 10 types of rare enemies, down from all of them."
      },
      {
        "title": "New Rare Enemies",
        "body": "**Two new rare enemies** have been added to the sewers:\n\n**Gnoll Exiles** are exceptionally strong, but also wary of combat. They won't attack unprovoked, so you can just let them pass, but maybe you'll be interested in the loot they carry...\n\n**Hermit Crabs** are sturdy but slow crabs that use a broken barrel for extra support. They're a bit tough to fight, but much easier to run away from, and have a good chance to drop some armor for you."
      }
    ],
    "source": "v3_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Exploration and Quest Score",
        "body": "I've made adjustments to how score is calculated to balance the difficulty of the various score categories a little better:\n\n**Exploration Score** is no longer all-or-nothing for each floor. It is now based on how many rooms were not fully explored. For each floor, score is reduced to 50%/20%/0% for 1/2/3+ missed rooms. The criteria for whether something is 'fully explored' is unchanged.\n\n**Quest Score** can now be reduced in a similar manner to boss score. Make sure to position well to avoid penalties! This reduction includes telegraphed attacks/effects (e.g. crystal spire, gnoll geomancer), and regular attacks that you should be able to always avoid (e.g. rot lashers, fetid rat's ooze). Cases where attacks are sometimes unavoidable (e.g. corpse dust wraiths, gnoll trickster) have some leeway before penalties apply."
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "**Highlights:**\n**-** Various small color tweaks to health bars, inventory buttons, and flare vfx to improve the experience for colorblind players\n**-** Custom notes for items can now be created or edited from the item's info window\n**-** Hero renaming can now be done in the hero info window while a run is in progress\n**-** All potions now refresh the duration of their specific effects. Previously the duration of some potion effects could stack on themselves\n**-** Added discovery hints for all catalog entries\n**-** Added landmark entries for lost backpack and beacon of returning"
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed the following bugs:\n**Highlights:**\n**-** Thrown weapons gaining or losing more accuracy than intended based on enemy adjacency\n**-** Shocking enchantment triggering its damage twice in many cases since v3.0\n**-** Runs in progress older than 2 months showing 'NO TEXT FOUND'\n**-** Allies not waking from magical sleep after it has healed them\n**-** Desktop versions downloaded via github not properly notifying when updates are available\n\n**Items:**\n**-** Players being able to take smith rewards multiple times in specific cases\n**-** Stone glyph not considering some evasion/accuracy buffs\n**-** Brimstone glyph not properly scaling past +50% glyph power\n**-** Boomerangs disappearing if the game was closed during their circle back animation\n**-** Crystal path rooms sometimes sorting items incorrectly when player had exotic crystals\n**-** Cursed wand of warding not using autotargeting"
      }
    ],
    "source": "v3_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.buffs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Cleric Buffs",
        "body": "Overall the Cleric is doing well following their initial release. Their winrate is low currently, but they are also very popular so I expect some of that is people still figuring them out. For the moment I'm focusing on multiple targeted buffs to specific Cleric mechanics that are weaker vs. others.\n\n**Base class:**\n**- Guiding light** base damage up to 2-8 from 2-6\n**- Holy Weapon & Ward** are now cast instantly\n**- Shield of Light** duration up to 5 from 4\n**- Divine Sense** is now cast instantly\n\n**Paladin:**\n**- Lay on Hands** healing up to 15/20/25 from 10/15/20\n**- Aura of Protection** dmg resist up to 20%/30%/40% from 15%/23%/30%"
      }
    ],
    "source": "v3_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.nerfs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Cleric Nerfs",
        "body": "A few Cleric mechanics are standouts in terms of power though, so I am scaling some of those back:\n\n**- Searing Light** dmg down to +3/+5 from +4/+6\n**- Enlightening Meal** charge gain down to +0.67/+1 from +1/+1.5\n**- Cleanse** is no longer cast instantly\n**- Hallowed Ground** barrier now caps at 30\n**- Flash** starting charge cost up to 2 from 1\n**- Stasis** charge cost up to 2 from 1, but duration +50%"
      }
    ],
    "source": "v3_X_Changes"
  },
  {
    "title": "v3.0",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v3_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released February 27th, 2025\n_-_ 197 days after Shattered v2.5.0\n_-_ 548 days after Shattered v2.0.0\n\nDev commentary will be added here in the future."
      },
      {
        "title": "The Cleric!",
        "body": "**Shattered Pixel Dungeon has another new hero, making for six total!!**\n\nThe Cleric is an entire new hero class **with a variety of unique spells that they learn via talents!** They can be unlocked by removing the curse on any piece of equipment, but existing players who already have a win will automatically unlock them!\n\nMuch like how the Duelist can use a bunch of weapon abilities, I want the Cleric to be an ability-centric hero focused on Magic. Unlike the Duelist, these abilities are tied into the hero and their talents, instead of equipment items."
      },
      {
        "title": "Cleric Subclasses",
        "body": "**The Cleric has two subclasses, each with their own emphasis!**\n\n**The Priest** is focused on ranged spell combat, effects that synergize with magical items like wands and artifacts.\n\n**The Paladin** is focused on melee spell combat and defensive power. Their effects most strongly synergize with weapons and armor."
      },
      {
        "title": "Cleric Armor Abilities",
        "body": "**The Cleric has three lategame armor abilities as well!**\n\n**Ascended Form** grants the Cleric access to new spells, extra attack ranged, and shielding whenever they cast spells.\n\n**Trinity** lets the Cleric access the effects of items they've previously identified in their run without the items themselves.\n\n**Power of Many** empowers or creates an ally for the Cleric, and grants them new spells to cast with that ally.\n"
      }
    ],
    "source": "v3_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Visual & Interface Changes",
        "body": "**Shattered's title graphic has been totally redrawn!** The new title graphic, by Aleksandar Komitov, improves on text quality and style while trying to stay true to the original title. There is now a landscape and portrait variant of this title as well.\n\nThe game's **Hero Splash Arts** have been improved as well! After so many years, Aleksandar has revised some of the game's hero splash arts to bring them up to his current standards:\n**-** The Huntress and Rogue have received major changes\n**-** The Mage has received moderate changes\n**-** The Duelist has received only tiny tweaks to some face details.\n**-** The Warrior's splash remains unchanged for the moment, but improvements to it are coming soon as well!\n\nThe **Games in Progress screen** has been expanded too, with up to 6 runs at once, info about recency, and sorting options."
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "**Highlights:**\n**-** Turned off auto-targeting in cases where it was almost always wrong (Bless spell, Wand of Warding, etc.)\n**-** Enemies are now more willing to switch targets if their target is retreating and they are being attacked by something else\n**-** Enemies are now more consistently drawn to the hero's position if they are attacked from out of visible range\n**-** Internal adjustments to hunger and regeneration effects, they should now be more responsive when hunger or regen rate changes.\n**-** Fixed Reclaim trap spell exploits, and allowed it to be dropped while charged\n**-** Traps triggered by time freeze ending now always resolve after other effects/actions (e.g. teleportation, item pickup)\n**-** Improved visual contrast for symbols on runestones"
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed the following bugs:\n**Highlights:**\n**-** Various issues with system gestures registering as game inputs on Android and iOS\n**-** Various cases where closing the game inside of the alchemy scene could result in lost progress\n**-** Rare cases where multiple ascension wins could be recorded for one run\n**-** Runestones working while hero is magic immune\n**-** Unstable spell never triggering scroll effects that could apply either in or out of combat\n**-** Exotic crystals trinket not applying to monster drops in many cases"
      }
    ],
    "source": "v3_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.buffs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Trinket Buffs",
        "body": "Overall trinket balance is in a much better place since v2.5, but there are still some that can do with being more powerful or fun to use:\n\n**- Chaotic Censer** now only spawns gasses when enemies are present, and gives a warning one moment before the gas is spewed.\n**- 13 Leaf Clover** slightly redesigned, now has a 15% chance to set damage to max and 10% chance to set damage to min per level. This results in ~10% more average damage at +3.\n**- Mimic Tooth** ebony mimics now have normal mimic stats, down from +25%, but still deal full damage on surprise attack.\n**- Trap Mechanism** now also makes 10% of a level's traps spawn visible per level.\n**- Shard of Oblivion** now prevents ID effects such as scroll of ID and wells of knowledge. Items are instead set to be ready to be IDed by the shard."
      },
      {
        "title": "Weapon Ability Buffs",
        "body": "The Duelist continues to do better following all the changes in v2.X updates. A couple of weapon abilities are still lagging behind though, and so I'm giving them a little help:\n\n**- Combo Strike** ability damage boost buffed by 25% for Gauntlets. 33% for Sai, 50% for Gloves.\n**- Charged Shot** knockback +1, base bonus damage on untipped darts +1."
      }
    ],
    "source": "v3_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.nerfs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Trinket Nerfs",
        "body": "Despite nerfs in v2.5 the Mossy Clump is still far and away the strongest trinket. For now I'm going to experiment with adjusting the ratios on the floors it grants.\n\n**- Mossy Clump** now generates grassy floors 1/3 of the time and water floors 2/3 of the time, instead of 1/2 each. This will usually result in one fewer grassy floor over a whole run.\n**- Mossy Clump** upgrade energy cost reduced to 10/15/20 from 20/25/30. This is now the same as other 'higher cost' trinkets."
      },
      {
        "title": "Shared Upgrades Nerf",
        "body": "Thrown weapons aren't an especially popular category of item to upgrade, and I would like to make more extensive changes to them in the future, but for the moment I'm making a targeted adjustment to the Shared Upgrades talent. The bonus damage it provided wasn't tied to the tier of thrown weapon used, which made T2 thrown weapons disproportionally powerful for the Sniper.\n\n**- Shared Upgrades** now grants 2.5%/5%/7.5% bonus damage per upgrade per tier, instead of a flat 10%/20%/30% bonus damage per upgrade. Functionally, this means -50% bonus dmg for T2 thrown weapons, -25% for T3, no changes for T4, and +25% for T5."
      }
    ],
    "source": "v3_X_Changes"
  },
  {
    "title": "v2.5",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v2_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released September 11th, 2024\n_-_ 119 days after v2.4.0\n\nDev commentary will be added here in the future"
      },
      {
        "title": "Journal Overhaul!",
        "body": "_The game's Journal interface has been completely overhauled!_\n\nThe Notes section has an entirely new grid-based UI with new icons, and _support for custom notes!_ Custom notes feature user-enterable text and can be tied to a floor, specific item, item type, or just be plain text.\n\nThe Catalogs section has also been moved to a grid UI, and has been massively expanded with _almost 500 entries!_ The catalogs now contain almost every item in the game, and a bestiary featuring almost every character, plant, and trap! There are also _9 new badges_ which can be unlocked by filling the catalogs out!\n\nYou can also now _view badges directly from the journal_, both the ones for your current run and overall badges.\n\nThe guidebook tabs are unchanged, and the lore tab has been merged into the catalogs."
      },
      {
        "title": "New Trinkets!",
        "body": "_Four new trinkets have been added!_ Bringing the total to 15 trinkets.\n\nThe _Salt Cube_ extends the duration that food keeps you full, but also reduces HP regeneration.\n\nThe _Vial of Blood_ increases the healing granted by major healing sources, but also slows that healing down.\n\nThe _Shard of Oblivion_ increases the amount of loot you'll find from enemies when you are wearing unidentified equipment.\n\nThe _Chaotic Censer_ randomly spreads gasses nearby, that are harmful to you and to enemies.\n\nThere is also now a fourth 'random' option when selecting trinkets, if you don't want any of the first three."
      },
      {
        "title": "Region Splash Arts!",
        "body": "_New splash arts have been added to the game's loading screens!_\n\nThere's one for each of the five regions, once again made by Aleksandar Komitov!\n\nLoading times have not been increased, but the first loading screen of each region now pauses to display that region's story text. This gives an opportunity to appreciate the art without making players wait longer on every loading screen. The game will even start panning the loading screen art during this pause for mobile portrait users!"
      }
    ],
    "source": "v2_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Interface Improvements",
        "body": "In addition to the journal overhaul, there are several smaller UI changes and additions in this update too:\n\n_Scrolls of Upgrade_ now have a preview window that appears when they are used, that summarizes how the stats of an item will change when upgraded.\n\nThe main menu _Badges Screen_ has been replaced with a new journal screen, containing the catalogs and guidebooks as well as unlocked badges.\n\nThe _Alchemy Screen_ has been adjusted, primarily for desktop users. The guidebook button is now more visible, and shows the guidebook to the side when used on desktop.\n\nThe game now displays a little congratulations message after your first win, and clarity on what winning the game unlocks has been improved."
      },
      {
        "title": "Cursed Wand Expansion",
        "body": "Cursed wand effects have been massively expanded! There are now 16 new effects bringing the total number of effects up to 32. These include simple common effects like shooting bubbles and new super rare effects like a giant supernova explosion!\n\nA few existing cursed effects have also been changed:\n_-_ Reduced healing from the uncommon health transfer effect by 50%\n_-_ The uncommon 'shock and recharge' effect is now a lightning bolt, does more damage to a target and grants less wand recharge\n_-_ The rare inter-floor teleport effect now caps at sending the player back 10 floors"
      },
      {
        "title": "Inventory Management Improvements",
        "body": "I've made various smaller changes to make inventory management a bit easier:\n\n_-_ The potion bandolier can now store the waterskin, and the scroll holder can now store arcane styli\n_-_ Converting a potion or scroll into alchemical energy now also identifies it\n_-_ Reduced the chance for multiple equipment drops from slimes, skeletons, guards, DM-200s, and golems\n_-_ Increased the base drop rate of equipment from DM-200s and golems to compensate\n_-_ Stones of Intuition now always get 2 uses each, even if the first guess is incorrect\n_-_ Dark dungeon levels no longer contain a torch, but also reduce vision by 3/8, down from 4/8"
      },
      {
        "title": "Bombs and Identification",
        "body": "I've fixed a long-standing exploit where players could use explosions to determine if equipment was upgraded. Explosions will now avoid destroying any equipment, previously they would destroy un-upgraded equipment only.\n\nAs compensation to this change, I'm changing up a runestone, and buffing bombs and explosion effects:\n\nFirstly _Stones of Detect Magic_ are a new item that replace stones of disarming. Each stone can be used on a piece of equipment to identify whether it is cursed, and whether it is enchanted/upgraded. This should give a few more options when it comes to IDing equipment."
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "_Highlights:_\n_-_ Enemies are now less willing to follow the hero's movement path when approaching from a distance\n_-_ Improved the quality of loot from tormented spirits\n_-_ Traps which choose targets now have a max range of 8 tiles (or 6 on dark floors)\n_-_ Burn and Ooze now end the moment water is entered, but still always do at least 1 turn of damage\n_-_ Improved visibility of the ambitious imp\n_-_ Trinkets can now be energized to get 5 energy back\n_-_ Rings transmuted from artifacts can now be +1 or +2 if the artifact was +5 or +10\n_-_ Vampiric no longer triggers on NPCs or allies\n_-_ Blooming now produces furrowed grass if regen effects are disabled during boss fights"
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed the following bugs:\n_Highlights:_\n_-_ Hall of Heroes pages 5-10 not syncing via Google Play Games on Google Play version\n_-_ Incorrect behaviour when game is force-closed from trinket selection window\n_-_ Scroll of remove curse not being consumed when freeing tormented spirits\n_-_ Sleeping enemies not being alerted by allies in many cases\n_-_ Shopkeepers often failing to clear gasses from their shops\n_-_ Ripper Demons refusing to leap onto enemies above chasms\n_-_ Cases where a locked laboratory room could contain the solution potion to a hazard room that contains its key"
      }
    ],
    "source": "v2_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.buffs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Trinket Buffs",
        "body": "I'm handing out buffs to several trinkets that are underperforming:\n\n_- 13 Leaf Clover_ upgrade cost up, but it now only affect the hero's damage rolls. It no longer applies to armor or enemy attacks. This should preserve the intended chaos of the effect without making enemies way more dangerous.\n_- Dimensional Sundial_ upgrade cost up, but it now slightly reduces enemy spawn rates during daytime. 'nighttime' has also been adjusted to be 8pm-8am, from 9pm-7am.\n_- Wondrous Resin_'s bonus cursed wand effects are now always neutral or positive.\n_- Mimic Tooth_ now boosts loot from all mimics."
      },
      {
        "title": "Duelist Buffs",
        "body": "The Duelist is doing much better balance-wise since v2.4.0, but there are various specific abilities that are getting boosts this update:\n\nWeapon Abilities:\n_- Lunge, Cleave, Spike, Retribution, and Brawler's Stance_ abilities all now deal more bonus damage\n_- Crossbow's Charge Shot_ ability can now also cause a melee attack to knock back, or an untipped dart attack to deal bonus damage. Tipped dart benefits unchanged.\n\nTalents:\n_- Liquid Evasion_ talent evasion at +1 reduced to 3x from 4x, but the talent now also grants bonus accuracy on the next attack. \n_- Lethal Haste_ talent now grants instant movement, instead of haste.\n_- Swift Equip_ talent's second use at +2 no longer has a 5 turn timer.\n_- Deadly Followup_ talent damage per level up to +10% from +8%.\n_- Precise Assault_ accuracy bonus increased to 2x/5x/inf., up from 2x/4x/8x.\n_- Expose Weakness_ talent now applies weakness as well as vulnerable."
      },
      {
        "title": "Monk Buffs",
        "body": "v2.4.0's Duelist buffs were mainly focused on weapon abilities, which mainly benefit the Champion, so it makes sense that the Monk has fallen a little behind. I'm giving out several buffs and mechanics changes to boost the Monk back up, which should improve every ability she has, except meditate.\n\n_-_ Removed ability cooldowns entirely, except for flurry which has a 1 turn cooldown\n_- Flurry_ damage increased by 50%\n_- Focus_ now works on magic attack and has infinite duration\n_- Dash_ range increased by 33%\n_- Dragon Kick_ damage doubled\n\n_- Unencumbered Spirit_ energy gain changed to 50%/75%/100% from 40%/80%/120%\n_- Combined Energy_ is now more permissive and reduces charge use by 1, instead of 50%"
      },
      {
        "title": "Other Buffs",
        "body": "_- Wand Preservation_ talent now always succeeds, no longer grants arcane resin on failure, and is limited to 1 use at +1, and 1 use per level at +2. \n_- Rogue's foresight_ talent trigger chance increased to 75% at +1 and 100% at +2, up from 60% and 90%.\n_- Hold Fast_ talent now grants 1-2 armor per level, up from 0-2.\n\n_- Ring of Energy_ charge rate boost up to 17.5% per level, from 15%.\n_- Unstable Brew_ now guarantees an appropriate potion effect when thrown or drank, instead of making it more likely.\n_- Unstable Spell_ now guarantees an appropriate scroll effect based on nearby enemies, instead of making it more likely.\n"
      }
    ],
    "source": "v2_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.nerfs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Mossy Clump & Grassy Floors",
        "body": "The Mossy Clump is still far and away the strongest trinket, despite several nerfs since adding it. At this point it's clear the value of that trinket is more reflective of how powerful grassy floors are, rather than the trinket itself.\n\nSo, I'm nerfing the drop-rate of dew from grassy floors by 50%, meaning that they will generate 2x as much dew as a regular floor on average, down from 4x. Seed drops from these floor are unaffected.\n\nThis reduces the bonus dew granted by the mossy clump by 67%, which should hopefully bring it more in-line with other trinket."
      },
      {
        "title": "Stone of Aggression",
        "body": "_Stones of Aggression_ were meant to have some use during boss fights, but currently they're too strong in that case, especially with many challenges enabled:\n\n_-_ Bosses now take 1/2 damage from their minions when affected by aggression, the final boss specifically takes 1/4 damage.\n_-_ Aggression duration vs. regular enemies up to 20 turns, from 5."
      },
      {
        "title": "Other Item Nerfs",
        "body": "_- Whip's Lash Ability_ bonus damage reduced to 0%, from +20%. Ability still guarantees a hit on every target.\n\n_- Ring of Haste_ bonus speed per level reduced to 17.5% from 20%.\n\n_Elixir of Featherfall_ adjusted:\n_-_ Output quantity reduced to 1 from 2\n_-_ Recipe energy cost reduced to 10 from 16\n_-_ Falling into a chasm now reduces effect duration by 10 turns instead of ending it. Total duration unchanged at 50 turns."
      }
    ],
    "source": "v2_X_Changes"
  },
  {
    "title": "v2.4",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v2_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released May 15th, 2024\n_-_ 118 days after Shattered v2.3.0\n\nMore dev commentary will be added here in the next major update"
      },
      {
        "title": "Trinkets!",
        "body": "_A new category of item has been added: Trinkets!_\n\nTrinkets are a new item type produced and upgraded via alchemical energy, and are more about tweaking gameplay variables than giving direct power or utility.\n\nLook out for a trinket catalyst in the early stages of the game, which you can use at the first alchemy pot to produce one of three trinket options. There are _11 trinkets in total_."
      },
      {
        "title": "New Rooms",
        "body": "_New standard rooms have been added to the various regions of the game!_\n\nThis includes one totally new room per region, and two new variants of entrance/exit rooms per region. Rooms that are mostly empty rectangles are now much less common, and there's a bunch of variety for which rooms can have entrance/exit stairs in them.\n\nEntrance rooms are now also capable of merging with other rooms in a dungeon floor, but there are some guarantees so that enemies won't ever be near you right after descending to a new floor."
      },
      {
        "title": "More Holiday Items",
        "body": "_I've added more holiday items for the rest of 2024!_\n\nExpect to see some new temporary holiday overrides for cornish pasties for:\n_-_ Pride in late June\n_-_ Shattered's Birthday in early August\n_-_ Pixel Dungeon's Birthday in early December\n_-_ New Years in late December and early January\n\nThis is in addition to the usual pumpkin pie around Halloween and candy cane around the Winter Holidays.\n\n...I may have also added a tiny little surprise for Rat King's birthday, but that won't appear until 2025."
      }
    ],
    "source": "v2_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Duelist Weapon Abilities",
        "body": "I'm making some overarching changes to the Duelist's weapon abilities, to make them stronger and feel more impactful:\n_-_ Weapon ability charge speed down by 33%\n_-_ Weapon ability charge cap reduced to 2-8, from 3-10\n_-_ Weapon abilities buffed across the board\n_-_ Some talents adjusted to account for weapon charges being less frequent\n_-_ Weapon abilities now directly state their damage ranges\nCheck the buffs and talent changes section for specific weapon ability and talent changes.\n\nThere are also some changes to the Champion subclass to go along with this:\n_-_ Champion's two weapons now share a charge count, but Champion gets boosted max charges and charge speed.\n_-_ Champion's secondary charge talent has been replaced with a new talent that encourages varied ability use."
      },
      {
        "title": "Alchemy Changes",
        "body": "I've made a bunch of changes to the alchemy system to streamline things and complement the addition of trinkets:\n\n_-_ Catalysts have been removed entirely, recipes that required one now simply cost 8 or 9 more energy.\n_-_ A new unstable brew and spell have been added, which give random potion/scroll effects.\n_-_ Aqua Blast and Featherfall are now a brew and elixir, otherwise unchanged.\n_-_ High value potions/scrolls now grant a little more energy if they are energized.\n_-_ Alchemy pots now always spawn on the 3rd or 4th floor in each region.\n_-_ Various UI improvements have been made to the alchemy screen.\n\nVarious specific alchemy items have also received changes to their energy cost, output quantity, or mechanics. Check the buffs and nerfs section for more details on those."
      },
      {
        "title": "Talent Changes",
        "body": "Duelist talents have been changed to account for adjustments to weapon charge mechanics:\n_- Aggressive Barrier_ shielding increased to 3/5 from 3, threshold changed to 50% from 40%/60%.\n_- Focused Meal_ charge boost reduced to 0.67/1 from 1/1.5.\n_- Weapon Recharging_ boost reduced to every 15/10 turns from every 10/6 turns.\n_- Counter Ability_ now grants up to 1.5 charges, instead of reducing cost.\n\nI've made some changes meant to improve some of the least popular T1 talents:\n_- Cached Rations_ now awards a smaller number of unique 'supply rations'. These rations grant a little healing and cloak charge.\n_- Test Subject and Tested Hypothesis_ have been replaced with two new talents that grant small combat bonuses.\n\nPlus one change to an unnecessarily complex T1 talent:\n_- Hearty Meal_ has been simplified, now just has one threshold at 30% HP"
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "_Highlights:_\n_-_ Potion and Scroll talents can now trigger from elixirs, brews, and spells\n_-_ Ankh resurrection window now warns if two items aren't selected\n_-_ Trying to attack an enemy that has charmed you now shows a warning\n_-_ Enemies seen via mind vision can now be auto-targeted, but the game won't auto-aim as aggressively for performance reasons\n\n_Heroes:_\n_-_ Gladiator and Monk now include brief ability descriptions in their subclass descriptions\n_-_ Ability descriptions for Gladiator and Monk now change if their abilities are empowered"
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed the following bugs:\n_Highlights:_\n_-_ Ruins rooms in the last region using incorrect wall shapes since v2.2.0\n_-_ Rare cases where some victory badges would not save if game was immediately closed\n_-_ Rare cases where game actors could continue to process for a moment when hero falls into a chasm\n_-_ Various cases where characters would not play death animations if they died while paralyzed\n_-_ Dwarf King now only clears minions that are still allied with him when transitioning phases\n\n_Heroes:_\n_-_ Duelist's swift equip not working during time freeze\n_-_ Monk's flurry of blows not using projecting enchantment when empowered\n_-_ Various battlemage on-hit effects not showing as magical damage\n_-_ Empowered strike talent not working with blastwave\n_-_ Challenge ability incorrectly working on neutral mobs\n_-_ Seer shot talent not working in blacksmith quest area"
      }
    ],
    "source": "v2_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.buffs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Weapon Ability Buffs",
        "body": "_- Lunge_ damage up\n_- Cleave_ damage up, is now instant if it kills, but no longer chains\n_- Heavy Blow_ damage up, non-surprise penalty changed to no bonus damage\n_- Sneak_ charge cost down to 1 from 2, invis duration now scales\n_- Combo Strike_ damage up, combo duration now resets on hit (like gladiator)\n_- Spike_ damage up\n_- Defensive Stance_ charge cost down to 1 from 2, duration now scales\n_- Harvest_ charge cost down to 1 from 2, bleed amount up, is now constant, and deals regular damage to bleed-immune foes\n_- Sword Dance_ charge cost down to 1 from 2, duration now scales, ACC boost up to 50%\n_- Block_ duration now scales, now keeps blocking until you attack\n_- Lash_ now deals bonus damage and is guaranteed to hit all targets\n_- Spin_ charge cost down to 1 from 2, damage up\n_- Runic Strike_ enchant boost now scales\n_- Charge Shot_ AOE up to 7x7 from 5x5, dart durability boost now scales\n_- Retribution_ is now instant if it kills\n_- Brawler's Stance_ now deals bonus damage, reduces recharge speed instead of costing charge per hit"
      },
      {
        "title": "Alchemy Buffs",
        "body": "Firstly, many items have received simple energy cost reductions. Note that all energy costs are after accounting for catalyst removal\n_- Caustic Brew_ cost down to 1 from 2\n_- Blizzard Brew_ cost down to 8 from 11\n_- Shocking Brew_ cost down to 10 from 14\n_- Aqua Brew_ cost down to 8 from 11\n_- Elixir of Dragon's Blood_ cost down to 10 from 14\n_- Telekinetic Grab_ cost down to 10 from 11\n_- Beacon of Returning_ cost down to 12 from 15\n_- Magical Infusion_ cost down to 12 from 13\n_- Recycle_ cost down to 12 from 17"
      },
      {
        "title": "Ghost and Blacksmith Enchantments",
        "body": "I've given a slight boost to the rewards of the Ghost quest and Blacksmith's smith reward, aimed at making enchantments/glyphs more likely. this should make these rewards a bit more interesting more often.\n\n_-_ Ghost reward enchant rate up to 20% from 10%\n_-_ Blacksmith smith reward enchant rate up to 30% from 0%"
      }
    ],
    "source": "v2_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.nerfs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Alchemy Nerfs",
        "body": "_- Elixir of Might_ cost up to 16 from 14 (after account for catalyst removal)\n_- Phase Shift_ cost down to 10 from 13, but output quantity down to 6 from 8"
      }
    ],
    "source": "v2_X_Changes"
  },
  {
    "title": "v2.3",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v2_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released January 18th, 2024\n_-_ 92 days after Shattered v2.2.0\n\n2.3.0 was originally going to contain two new variants for the caves quest, but after a longer than expected dev cycle plus the holidays, I opted to release v2.3.0 with just one more variant and move on to other content for a while, instead of spending even more time on the caves quest.\n\nWhile I'm very happy with how both caves quest variants turned out, I decided to actively try to reduce the amount of extra work quest variants will cause me in future quest additions.\n\nThis update also included several fun extra items. I had always intended to add more holiday items after the initial ones in v0.3.3, but it ended up taking me a bit more than 9 years years to do it! Remains in Shattered have also been heavily nerfed from their original form, and so I wanted to add something new to them to try and improve their feel."
      },
      {
        "title": "Gnoll Caves Quest",
        "body": "_A second variant has been added to the caves quest!_\n\nThis variant features _gnolls and earth-moving magic._ Expect to spend a bit more time digging, as this environment features collapsed walls, boulders, and angry gnolls wielding spears and earth-moving devices. Their magic is quite chaotic, so be ready to dodge and possibly get the gnolls caught in their own attacks.\n\nThe boss for this variant is the _gnoll geomancer,_ an experienced gnoll with access to lots of mobility and earth-moving power."
      },
      {
        "title": "New Remains Items",
        "body": "_Heroes remains now contain a new unique item that varies based on the class of the hero that died._\n\nThese items are single use consumables that provide a small benefit that's themed after the hero who died. There are also two new badges relating to these items.\n\nRemains now always contain a signature remains item in addition to an extra item from the previous run, if one was chosen. This replaces the previous behaviour, where remains would contain 50 or 10 gold if no eligible item could be chosen.\n\nAdditionally, remains which contain a stackable item from the previous run now cap the quantity of that item at 3."
      },
      {
        "title": "New Holiday Items",
        "body": "Shattered has had little holiday food items that temporarily replace cornish pasties ever since 2016, but only for Halloween and the Winter Holidays. Throughout 2024 you'll see a bunch of new items for more holidays through the year, which all have different tiny bonus effects when eaten.\n\nFor now I have implemented items for Lunar New Years and Easter, with more on the way in future updates.\n\nI've also shortened the duration for Halloween and the Winter Holidays after 2023, so as not to make the game overly festive in the later months of the year, and nerfed the healing effect on Halloween pumpkin pies."
      }
    ],
    "source": "v2_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Floating Text Icons",
        "body": "The little bits of floating text that appear above characters to indicate damage, positive effects, and currency gain now have tiny icons to indicate the type!\n\nFor damage, it is now shown whether the damage is physical, magical, or if it comes from a particular debuff or DOT effect. There are separate physical damage icons depending on whether armor reduces the incoming damage. Armor never reduces magical or DOT damage. Damage text is also now always red,  warnings and negative effects are always orange.\n\nFor positive effects, icons are now shown for healing, shielding, and exp gain. Loads of healing or shielding effects which previously didn't show floating text now do as well."
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "_Highlights:_\n_-_ Improved the sprites for Armored Brutes and DM-201s\n_-_ The troll blacksmith no longer works on cursed items\n_-_ Reduced the chance for sleeping enemies to clump together in caves quest levels\n_-_ Random scroll and potion drops are now more consistent throughout a run\n\n_Enemies:_\n_-_ DM-300's rockfall attack now uses positional danger indicators\n_-_ Improved visual clarity of sparks in the DM-300 fight\n_-_ Removed unnecessary game log entries when DM-300 uses abilities\n_-_ Phantom piranhas now die on land if there is no water to teleport to"
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed the following bugs:\n_Highlights:_\n_-_ Enemies continuing to fight each other after amok expires in many cases\n_-_ Some inter-level teleportation effects working inside caves quest level\n_-_ Transmutation being usable on the pickaxe during the caves quest\n_-_ Unintended changes to reforge functionality when both items are the same level\n_-_ Rounding errors causing tipped darts to last longer than intended in some cases\n\n_Quests:_\n_-_ Crystal spire being considered a mini boss, not a full boss\n_-_ Crystal spire attacks ignoring damage-resisting effects\n_-_ Cases where remains would fail to appear in the new mining level\n_-_ Blacksmith landmark entry not clearing when you have spent all favor\n_-_ Rare cases where hero could appear to be on top of crystal spire\n_-_ Corpse dust quest tracking all wraiths instead of just the ones it spawned\n_-_ Some cases where new rot garden room could spawn much smaller than intended"
      }
    ],
    "source": "v2_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.buffs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Hero Abilities",
        "body": "No nerfs this time, and just a couple targeted buffs to hero abilities/talents.\n\n_- Rogue's Foresight_ talent trigger chance increased to 60% at +1 and 90% at +2, up from 50% at +1 and 75% at +2.\n\n_- Elemental Strike_ ability base range increased to 4 from 3."
      }
    ],
    "source": "v2_X_Changes"
  },
  {
    "title": "v2.2",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v2_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released October 18th, 2023\n_-_ 138 days after Shattered v2.1.0\n\nv2.2.0 was the first quest overhaul update since v0.3.2 in 2015!\n\nThis highlights just how much Shattered has grown since those days. A quest overhaul has gone from adding a couple rooms and enemy types to an entire new sub-region of the game with its own unique gameplay. It ended up taking me a lot longer to make this new quest than I initially expected though, as I had trouble settling on a design.\n\nOriginally this quest was going to be much more focused on mining and ores, like Motherlode, Dome Keeper, or Miner Disturbance. In early testing this just wasn't fun though. I eventually realized that I was trying to jam a different game into the middle of Shattered, but instead I needed to use mining to enhance Shattered's existing gameplay. That led to the current quest design, which I think works quite well!"
      },
      {
        "title": "New Blacksmith Quest!",
        "body": "_Shattered Pixel Dungeon's blacksmith quest has been completely redone!_\n\n_The quest now takes place in a new sublevel, with one entirely new environment, and two more on the way in v2.3!_ Each environment has its own set of hazards, level generation logic, and unique enemies.\n\n_The quest area features a new mining mechanic._ In addition to digging out gold, you can tunnel through walls to create new routes and evade hazards.\n\n_The quest rewards are also massively expanded._ The better you do on the quest, the more favor you'll earn in exchange for blacksmithing services. The old reforge option is still available, but there are several new options too."
      },
      {
        "title": "New Music!",
        "body": "_Shattered Pixel Dungeon's soundtrack has been massively expanded!_ The game's soundtrack runtime has doubled in total, with almost 20 minutes of new audio by the game's composer: Kristjan Thomas Haaristo.\n\n_The existing region tracks have been expanded._ Each track now has three total segments, instead of two. All of these segments play in a semi-random pattern, increasing variety for the game's more frequently heard music.\n\n_Each region also has a new 'intense' track._ These tracks play while completing region quests and also during the ascension challenge.\n\n_Lastly, four 'finale' tracks have been added._ Three of these tracks play when you are about to defeat the game's three later bosses, and one plays right before securing victory (either grabbing the amulet or reaching the end of ascension)."
      },
      {
        "title": "Prison Quest Changes",
        "body": "The game's second quest has received a bunch of adjustments to make it more engaging.\n\n_Corpse Dust Quest:_ The mass grave room now always spawns at least a bit away from the entrance, and wraith spawning is more consistent.\n\n_Elemental Embers Quest:_ The newborn elemental has been reworked:\n_-_ HP up to 60 from 30, attacking power reduced, no longer ignites on-hit\n_-_ Now shoots an avoidable fireball in a 3x3 area\n_-_ The summon elemental spell is unchanged\n\n_Rotberry Quest:_ Overhauled the rot garden room:\n_-_ Rot lashers are now much stronger, but take 1 turn to notice an adjacent enemy before attacking\n_-_ Room layout is now much more chaotic, with more grass and crumbling walls\n_-_ There is now a guaranteed safe path to the rot heart"
      }
    ],
    "source": "v2_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Hostile Champions",
        "body": "I've decided to make some changes to the hostile champions challenge, to better balance the difficulty of each of the champion types, and address some common feedback about difficulty spikes:\n\n_- Projecting Champions_ now have +3 attack range, instead of infinite range\n_- Blazing Champions_ now cannot spread fire onto water tiles\n_- Growing Champions_ now gain stats 25% more slowly\n_- Blessed Champions_ now have 4x accuracy and evasion, up from 3x\n_- Giant Champions_ now take 80% reduced damage, up from 75%\n_- Antimagic Champions_ now take 50% reduced damage, up from 25%"
      },
      {
        "title": "T2 Potion and Scroll Talents",
        "body": "The T2 potion and scroll talents have been reworked to trigger on a more broad range of items, and have had their names and effects changed as a result:\n\n_-_ Warrior, Huntress, and Duelist talents now trigger on any potion, not just potions of healing. Their effects are doubled when using potions of strength or experience.\n_-_ Mage and Rogue talents now trigger on any scroll, not just scrolls of upgrade. Their effects are doubled when using scrolls of upgrade or transmutation.\n\n_-_ Warrior effect reduced to 50/75% shield, from 67/100%\n_-_ Mage effect changed to +2 levels on the next 2/3 wand zaps\n_-_ Rogue effect changed to 3/5 turns of invisibility\n_-_ Huntress effect reduced to 1/2 turns of rooting and 4/6 grass, from 2/3 root and 5/8 grass\n_-_ Duelist effect unchanged\n\n_-_ The Mage now also has a new T3 talent: 'desperate power', as the above change effectively moves the Empowering Scrolls talent to T2."
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "_Highlights:_\n_-_ Shopkeepers now warn the player once before fleeing when they are damaged\n_-_ The sad ghost now always spawns at the end of the level it appears in and does not leave the exit room\n_-_ Bosses from the sad ghost's quest now tend to wander toward the hero\n_-_ Crystal path rooms have been redesigned to give the player more choice over the items they get\n_-_ Increased the value of lower-exp enemies in sacrifice rooms. This is most noticeable in early floors, especially when sacrificing rats.\n_-_ Equipping two of the same ring now shows their combined effect in their descriptions\n_-_ Added a new Language: Belarusian!"
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed the following bugs:\n_Highlights:_\n_-_ Some items being incorrectly consumed when the game is closed while they are being used\n_-_ Mage's Staff not being affected by the degrade debuff\n_-_ Further characters sometimes rendering on top of closer large characters\n\n_Items:_\n_-_ Dwarf King's Crown rarely triggering the effect of the runic transference talent\n_-_ Exploit where multiplicity curse could be used to skip some of Dwarf King's second phase\n_-_ Various errors with class armor conversion and Warrior's broken seal\n_-_ Ring of Force incorrectly displaying +99.99% when at +7, instead of +100%\n_-_ Living Earth and Transfusion wands granting their self-buffs when shooting NPCs\n_-_ Several obscure issues with noisemakers\n_-_ Trap effects from reclaim trap spell not scaling with ascension challenge\n_-_ Horn of Plenty occasionally having the wrong visuals for its charge state"
      }
    ],
    "source": "v2_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.buffs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Weapon Ability Buffs",
        "body": "Weapon abilities are overall in a much better place now, but there are still a couple that need a boost:\n\n_- Sneak_ ability (Dagger, Dirk, and Assassin's blade) reworked. Now lets the Duelist instantly blink for 6/5/4 tiles of distance and grants 1 turn of invisibility, instead of granting 10/8/6 turns of invisibility.\n\n_- Harvest_ ability (Sickle and War Scythe) bleeding amount increased to 110%/90% of damage, from 100%/80% of damage.\n\n_- Brawler's Stance_ ability (Ring of Force) charge use down to 1/6 per attack, from 1/4 per attack."
      }
    ],
    "source": "v2_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.nerfs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Weapon & Curse Nerfs",
        "body": "Relatively mild changes here, a slight nerf to a new weapon and nerfs to the two most harmful curses (i.e. they are less detrimental now).\n\n_- Katana_ blocking down to 0-3 from 0-4\n\n_- Sacrificial_ curse bleeding amount reduced by ~25%\n_- Sacrificial_ curse no longer always deals a minimum of 1 bleeding when it triggers\n\n_- Corrosion_ curse turns of ooze down to 10, from 20."
      },
      {
        "title": "Ascension Challenge",
        "body": "The combination of enemy stat scaling adjustments and the switch to boosting HP instead of reducing damage taken has made the earlier floors in the ascension challenge a little harder than intended, so I'm scaling things back:\n\n_-_ Reverted the v2.1.0 increase to enemy stats in the caves and prison during the ascension challenge."
      }
    ],
    "source": "v2_X_Changes"
  },
  {
    "title": "v2.1",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v2_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released June 2nd, 2023\n_-_ 83 days after Shattered v2.0.0\n\nv2.1.0 was meant as a fairly quick followup to v2.0.0, aimed mainly at making followup tweaks to the Duelist.\n\nThis was the first major wave of Duelist buffs, aimed mostly at boosting weapon abilities. Many of her abilities had various requirements/downsides, and weren't suitably rewarding to compensate. This led to the basic no-drawbacks cleave ability being the strongest one by quite a bit. The Duelist ended up needing further help, but this update went a long way toward fixing the biggest complaint I had received, that the Duelist felt too dependent on finding specific weapons.\n\nThere was also a variety of side content in this update, most of which was varied, but some of it was targeted at more Duelist variety by adding a few more weapons."
      },
      {
        "title": "New Weapons!",
        "body": "Three new weapons have been added to the game!\n\n_The Katana_ is a tier-4 defensive weapon that was designed to respond to the common feedback point of players wanting a higher tier weapon with the rapier's ability. Just like with her rapier, the Duelist can _lunge_ at enemies with a katana, dealing bonus damage.\n\n_The Sickle_ and _War Scythe_ are T2 and T5 weapons that trade in some accuracy for increased base damage. The Duelist can use the _harvest_ ability with these weapons, which deals a large amount of bleeding instead of direct damage, but costs 2 charges."
      },
      {
        "title": "New Exotic Enemies",
        "body": "An exotic variant has been added for wraiths and piranhas!\n\n_Tormented Spirits_ replace 1 in every 100 wraiths, and have higher stats along with a unique interaction. Using a scroll of remove curse on these spirits will save them from their curse, peacefully defeating them and giving you an uncursed equipment reward!\n\n_Phantom Piranhas_ replace 1 in every 50 piranhas, and can teleport either to attack or retreat whenever they take damage. They're harder to kill, but give valuable phantom meat as a drop, instead of regular mystery meat. They're also a reference to the phantom fish quest from the original Pixel Dungeon!"
      },
      {
        "title": "Shop Interface Improvements",
        "body": "_A new UI has been added when interacting with shopkeepers._ This UI lets you talk with them and buyback the 3 most recently sold items!\n\nI plan to add more dialogue and region-specific shopkeepers in the future, but for now there is a bit of dialogue that varies based on the region and the hero you're playing as."
      }
    ],
    "source": "v2_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Ascension Changes",
        "body": "I've made several changes to the Ascension challenge to make it more fun, mesh better with some items/effects, and to smooth out its difficulty:\n\n_-_ Enemies now gain increased max HP during ascent, instead of damage resistance\n\n_-_ Enemies now grant exp to the hero up to level 30 while ascending\n_-_ Even at level 30, on-exp-gain effects will now still trigger as long as the amulet's curse is being weakened\n\n_-_ Increased enemy stat scaling in the earlier floors of the caves and prison"
      },
      {
        "title": "Precise Assault",
        "body": "The _Lightweight Charge_ talent has been completely replaced with a new talent: _Precise Assault_. This new talent grants a big accuracy boost for 1 attack after using a weapon ability, encouraging interweaving special and regular attacks.\n\nLightweight Charge is removed as it was originally designed much earlier in the Duelist's development process. This was before mechanics like Swift Equip, the Champion's Dual wielding, or Unencumbered Spirit existed. Those mechanics do a much better job of encouraging using abilities on lower tier weapons."
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "_Highlights:_\n_-_ Enemy misses now interrupt the hero, just like hits\n_-_ Boss regen limits are now less permissive, especially with badder bosses enabled\n_-_ Certain Weapons and Wands are no longer slightly more likely to spawn than others\n_-_ Players are now less likely to find multiple of the same weapon/wand/ring\n_-_ Slightly improved the final loot from crystal path rooms\n_-_ The toolbar's dimming behaviour is now less visually disruptive\n_-_ Added visual buffs for some Duelist and Huntress talents\n_-_ Shattered Supporters on Google Play now have access to 10 HoH pages, up from 4"
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed the following bugs:\n_Highlights:_\n_-_ Various rare crash errors\n_-_ Scrolls of Transmutation triggering the swift equip talent\n_-_ Evil Eyes meleeing at a distance in rare cases\n\n_Items:_\n_-_ Rare rounding errors when determining speed of augmented weapons\n_-_ Ethereal chains clearing invisibility before they activate instead of after\n_-_ Some spells not clearing invisibility\n_-_ Grim enchantment interacting incorrectly with some damage resistance effects\n_-_ Kinetic enchantment building damage from ally kills\n_-_ Artifact -> Ring transmutation generating a purely random ring\n_-_ Wand of Lightning not spreading correctly to flying enemies over water\n_-_ Errors when transmuting an equipped artifact into a ring\n_-_ Displacing darts not properly granting vision of teleported enemies in some cases\n_-_ Empty item spots on the floor 20 shop"
      }
    ],
    "source": "v2_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.buffs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Whip",
        "body": "The whip is getting a quick and simple buff, as it is performing a bit worse than its T3 counterparts:\n\n_- Whip_ base damage increased to 3-15 from 3-12"
      },
      {
        "title": "Weapon Abilities",
        "body": "Several of the Duelist's weapon abilities have not been performing as well as I'd hoped, even after the buffs in v2.0.1. It seems that I've overestimated how much the drawbacks I added have held back many of these abilities. My hope with these changes is to better balance other abilities versus the simple-yet-effective Cleave.\n\nFirstly, some abilities need relatively little help:\n_- Sneak_ invis duration up to 10/8/6 from 8/6/4\n_- Combo strike_ damage boost up to 45/40/35%, from 40/35/30%\n_- Spike damage_ bonus up to 45/30% from 40/30%\n_- Defensive Stance_ evasion boost up to 3x from 2x, duration down to 5 turns from 6\n_- Lash_ is now guaranteed to hit the closest target\n_- Block_ duration up to 8/6 from 5/4\n_- Runic Slash_ enchant bonus up to +300% from +250%"
      },
      {
        "title": "Duelist Subclasses",
        "body": "The Duelist's subclasses have not had as many problems as her weapon abilities, so the changes here are more incremental. I've been more generous with the Monk, in anticipation that the weapon ability changes will be more beneficial to the Champion:\n\n_Champion:_\n_- Combined Lethality_ HP threshold up to 13/27/40 from 10/20/30\n\n_Monk:_\n_- Unencumbered Spirit_ energy boost up to 40/80/120% from 33/67/100%. Boost at +3 when unarmed removed\n_- Combined Energy_ now refunds 50% of energy spent, up from 33%\n_Monastic Vigor:_\n_-_ Flurry enchantment power up to 100% from 75%\n_-_ Dash range boost up to +3 from +2\n_-_ Dragon Kick damage boost up to +50% from +33%"
      },
      {
        "title": "Duelist Armor Abilities",
        "body": "Armor abilities are also getting more minor changes, targeted at specific talents and the elemental strike ability:\n\n_- Elemental Strike_ AOE effect base power increased by 20-33%, varying by enchantment\n\n_- Expose Weakness_ turns of vulnerable increased to 2/4/6/8 from 1/2/3/4\n\n_- Invigorating Victory_ base heal increased to 5/10/15/20 from 3/6/9/12"
      }
    ],
    "source": "v2_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.nerfs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Duelist Nerfs",
        "body": "The Duelist is also receiving a few very specific nerfs in v2.1.0:\n\n_- Meditate_ now grants the monk 8 turns of recharging, down from 10.\n_- Meditate_ recharging now begins after meditation ends, instead of when it starts.\n\n_- Elimination Match_ charge cost reduction down to 16/30/40/50% from 20/36/50/60%"
      }
    ],
    "source": "v2_X_Changes"
  },
  {
    "title": "v2.0",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v2_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released March 13th, 2023\n_-_ 160 days after Shattered v1.4.0\n_-_ 413 days after Shattered v1.0.0\n\nv2.0.0 introduced Shattered Pixel Dungeon's first ever new hero: the Duelist!\n\nThe Duelist was the first of two new heroes that were focused around active abilities, as opposed to focusing on equipment power (Warrior and Mage), or environment interaction (Rogue and Huntress). I see v2.0 as the beginning of another new era in Shattered's development, as after focusing on new platforms during most of v1.X, game updates instead started focusing on big content expansions.\n\nUnfortunately the Duelist ended up releasing quite weak. I overestimated how well an ability focused hero would perform versus the existing heroes. I erred much more on the side of making the next hero stronger, and so far that seems to be working out quite well."
      },
      {
        "title": "Duelist",
        "body": "_Shattered Pixel Dungeon has a new playable character!!_\n\nThe Duelist is an entire new hero class, _with a unique ability for every weapon in the game!_ She can be unlocked by earning a simple badge for equipping a T2 or higher weapon without a strength penalty. However, for existing players who already have a win she is unlocked by default!\n\nI want the Duelist to provide more interesting gameplay options for melee weapon focused builds, that have previously been fairly plain and simple compared to builds using other items."
      },
      {
        "title": "Duelist Subclasses",
        "body": "_The Duelist has two subclasses, with 3 more talents each!_\n\n_The Champion_ is a master of melee weapons who can equip a secondary weapon in addition to her primary one!\n\n_The Monk_ is a master of physical technique. As she defeats enemies, she gains energy which can be used on a variety of defensive and utlity-focused abilities."
      },
      {
        "title": "Duelist Armor Abilities",
        "body": "_The Duelist has three lategame armor abilities, with 3 more talents each!_\n\n_Challenge_ compels an enemy to fight the Duelist while all other enemies are temporarily frozen in time.\n\n_Elemental Strike_ produces a special effect that is based on the Duelist's weapon enchantment.\n\n_Feint_ allows the Duelist to sidestep an enemy's attack while they are focused on her afterimage."
      }
    ],
    "source": "v2_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Ascension Challenge",
        "body": "I'm making a few adjustments to the ascension challenge to slightly increase the difficulty of some regions, while also reducing the pressure to kill enemies a little bit:\n\n_-_ Enemies to kill per floor reduced to 2 from 2.5. Thresholds for all amulet debuff effects adjusted to compensate\n\n_- Ripper demon_ spawn rate increased if player is ascending\n\n_- Monk & Warlock_ stat boost up to 1.5x from 1.33x\n_- Elemental & Ghoul_ stat boost up to 1.67x from 1.5x\n\n_- Crab & Slime_ stat boost up to 8x from 6x\n_- Swarm_ stat boost up to 8.5x from 6.5x\n_- Gnoll & Snake_ stat boost up to 9x from 7x\n_- Rat_ stat boost up to 10x from 8x"
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "_Highlights:_\n_-_ The game now remembers if the player removes the waterskin from their quickslot right after starting a run\n_-_ The damage warning vfx now always interrupts the hero, regardless of any other factors\n_-_ The deadly misstep badge can now also be unlocked with disintegration traps\n_-_ Added metamorphosis effects to the two remaining talents that previously couldn't be gained by metamorphosis\n_-_ Desktop users can now toggle fullscreen with right-alt + enter\n_-_ Added a setting to enable/disable playing music in background on desktop\n_-_ Added a 5th games in progress slot for the Duelist"
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed the following bugs:\n_Highlights:_\n_-_ Various rare crash and freeze errors\n_-_ Softlocks caused by the warden using fadeleaf just as they start a boss fight\n_-_ Particle effects failing to appear in a bunch of rare cases\n_-_ AOE from gladiator's crush move invalidating Dwarf King's 'no weapons' badge\n_-_ Magic resistance being extremely effective against Grim traps at low HP\n_-_ Allies spawned by some armor abilities getting boosted stats during ascension\n_-_ One upgrade being lost when transferring class armor with a warrior's seal attached\n_-_ Transmuting a dried rose deleting any items held by the ghost\n_-_ Rare cases of hero stacking onto enemies when trying to swap positions with an ally\n_-_ Directable allies being easily distracted after being told to move\n_-_ Several on-kill effects incorrectly triggering when ghouls get downed"
      }
    ],
    "source": "v2_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.buffs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Item Buffs",
        "body": "I'm making several buffs to various items that could be performing a little better:\n\n_- Pickaxe_ can now benefit from upgrades enchantments and augmentation, if you feel like using it for fun.\n\n_- Ring of Energy_ now also applies a recharging boost to hero armor abilities. All the boosts it gives are now standardized to +15%.\n_- Ring of Arcana_ enchantment boost up to +17.5% per level, from +15%\n\n_- Glyph of Repulsion_ now only knocks back enemies who are adjacent to the hero. This should make it slightly better versus ranged enemies.\n_- Glyph of Flow_ now grants +50% movespeed in water per level, up from +25%\n\n_- Horn of Plenty_ now gains 2 levels from being fed a pasty, up from 1.5\n_- Horn of Plenty_ now gains 4 levels from being fed a meat pie, up from 3"
      },
      {
        "title": "Hero Buffs",
        "body": "A couple buffs to the two worst performing armor abilities/talents:\n\n_- Shrug it Off_ now just directly boosts the damage resistance from endure to 60/68/74/80%, instead of reducing max damage taken\n\n_- Wild Magic_ now spends 0.5 wand charges at base. Conserved magic can reduce this to 0.1\n\nI expect the next update will include more hero balance changes, after the dust settles from the Duelist."
      }
    ],
    "source": "v2_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.nerfs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Major Item Nerfs",
        "body": "I'm also making several significant nerfs to items with standout winrates this update:\n\n_- Round Shield_ blocking per level reduced to 0-1 from 0-2, base damage increased to 3-12 from 3-10\n_- Greatshield_ blocking per level reduced to 0-2 from 0-3, base damage increased to 5-18 from 5-15\n\n_Wand of Corruption:_\n_-_ Corrupted enemies now die over 100 turns, down from 200\n_-_ Doomed bosses now take +67% damage, down from +100%\n_-_ Battlemage corruption on-hit base proc rate reduced to 1/6 from 1/4\n\n_Wand of Regrowth:_\n_-_ Base charge limit increased to 20 from 8\n_-_ Charge limit scaling substantially reduced at wand levels 4 to 9.\n\n_Chalice of Blood:_\n_-_ Prick damage increased by 5 at all levels\n_-_ Now grants 1.15x-5x healing, down from 0x-10x\n\n_- Ethereal chains_ charge from gaining exp reduced by 40%"
      },
      {
        "title": "Smaller Item Nerfs",
        "body": "There are also some more minor nerfs to items that are just doing a bit too well:\n\n_- Ring of Furor_ attack speed boost per level down to 9.05% from 10.5%\n_- Ring of Evasion_ dodge boost per level down to 12.5% from 15%\n\n_- Blocking_ enchantment now grants 2+item level shielding, down from max HP/10\n\n_- Timekeeper's Hourglass_ sand bag cost up to 30 from 20\n_- Alchemist's Toolkit_ now requires 6 energy per level, up from 5\n\n_- Wand of Fireblast_ base damage reduced to 1-2 from 1-6 when spending 1 charge, and 2-8 from 2-12 when spending 2 charges. This is to offset the relatively high amount of DOT the wand deals at low levels."
      },
      {
        "title": "Hero Nerfs",
        "body": "T1 Talents:\n_-_ Warrior's T1 ID talent renamed from _Armsmaster's Intuition_ to _Veteran's Intuition_. The talent now focuses more on armor, to contrast with the Duelist.\n\nArmor Abilities:\n_- Heroic Energy_ lightly nerfed to 12/23/32/40% charge speed boost, from 13/24/34/43%\n\n_- Double Jump_ charge cost reduction down to 16/30/41/50%, from 20/36/50/60%\n\n_- Smoke Bomb_ range down to 6 from 10\n_- Shadow Step_ charge cost reduction down to 16/30/41/50%, from 20/36/50/60%"
      }
    ],
    "source": "v2_X_Changes"
  },
  {
    "title": "v1.4",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v1_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released October 4th, 2022\n_-_ 90 days after Shattered v1.3.0\n\nI called v1.4.0 'the big patch' while it was in development, as the goal of the update was to try and clear through a backlog of smaller fixes and improvements that was starting to get very long.\n\nI've kept getting so many reports that future updates have been pretty fix-heavy too though. Some of Shattered's players are very, very dedicated to pushing the game to its limits, and so it sometimes feels like every fix I make just prompts these people to go find problems elsewhere.\n\nThere was new content in v1.4.0 as well, most notably the addition of in-game lore! I've had lots of loose ideas for a proper backstory to Shattered for a long time, and v1.4.0 was the first update that started to put some of that into the actual game! Future lore has had to wait until after the addition of new heroes though."
      },
      {
        "title": "Lore Additions",
        "body": "_30 pages of lore text have been added to the game, scattered around the regions of the dungeon!_\n\nThese pages are found through the dungeon and go into a new tab in the journal window. Each region contains 6 pages that make up a short story that gives more details about that region and the people who have been there before the player."
      },
      {
        "title": "Ring of Arcana",
        "body": "_A new ring has been added that enhances enchantments and glyphs!_\n\nThe Ring of Arcana lets the player directly power up their enchantments and glyphs, instead of only being able to power them up by upgrading the item they are attached to. This can lead to be some really potent enchant/glyph effects at high ring levels."
      },
      {
        "title": "Sandals of Nature",
        "body": "_The Sandals of Nature have been given a new active ability!_\n\nRather than just using the effect of earthroot, the footwear of nature now use the effect of the seed most recently fed to them! These effects can be triggered on nearby enemies instead of just on you, opening up a bunch of tactical potential for this artifact.\n\nFor balance, the amount of extra seeds/dew the footwear gives has been reduced, and 1 additional seed is needed for each upgrade level."
      },
      {
        "title": "Berserker",
        "body": "_The Berserker's berserk ability is now manually activated, but has a much lower cooldown._\n\nI'm doing this to try and make the subclass a bit more engaging, players can now trigger berserk at any point when they have 100% or more rage. Berserking still gives a big bonus shield, letting the Berserker survive normally fatal encounters. The lower the Berserker's health, the more shielding he gets.\n\nThe Berserker's talents have been adjusted as well:\n_- Endless Rage_ Now grants bonuses to berserk duration and cooldown when above 100% rage.\n_- Berserking Stamina_ has been replaced with _Deathless Fury_, which lets berserking automatically trigger just like before, but at a high cooldown cost."
      },
      {
        "title": "Tutorial Additions",
        "body": "_A short guided tutorial has been added at the start of the game for new players._\n\nThis tutorial guides the player through their first few actions, and encourages reading the game log and guidebook.\n\nAs part of this tutorial change, initial story texts and the guidebook have been slightly adjusted, and there is a new pop-up for controller players that explains how to use the in-game cursor."
      }
    ],
    "source": "v1_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "T3 Talent Redesigns",
        "body": "I've made some pretty significant changes to three T3 talents that were either unpopular or too simplistic:\n\n_- Empowered Strike_ now gives a little less direct staff damage, but also boosts the staff's on-hit effect. This should make it more interesting while still encouraging staff melee play.\n_- Excess Charge_ now triggers when the Mage's staff is zapped at full charge, instead of on-hit, but the barrier effect is a bit stronger. This should encourage a mix of staff melee and zapping, instead of just pure melee at full charge.\n\n_- Bounty Hunter_ now increases enemy drop chance, instead of providing gold. This should make it more varied and interesting. The bonus also gets notably higher at high preparation charge, instead of scaling linearly."
      },
      {
        "title": "Blocking Enchant Redesign",
        "body": "Blocking has been slightly redesigned to provide a more visible benefit. Instead of always granting a little armor, the enchantment now has a chance to grant a larger shield.\n\nI don't expect that this will make the enchantment significantly stronger or weaker, but it should feel more impactful."
      },
      {
        "title": "Landscape Hero Select",
        "body": "Desktop and mobile landscape users will now see a new hero select screen that better makes use of screen real-estate."
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "_Highlights:_\n_-_ Daily runs can now be replayed for practice\n_-_ Updated translations and translator credits\n_-_ Added more achievements to Shattered on Google Play Games\n_-_ The buff bar now condenses itself if many buffs are visible at once. This raises the limit of on-screen buffs to 15\n\n_Hero Actions:_\n_-_ Waiting now always takes exactly 1 turn, regardless of hero speed\n_-_ Grass the hero is standing on can now be trampled by selecting the hero's position\n_-_ Hero now pauses before ascending/descending if enemies are nearby"
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed the following bugs:\n\n_Highlights:_\n_-_ Victory and Champion badges not being awarded in some cases\n_-_ Various rare crash and hang bugs\n_-_ Various minor visual/textual errors\n\n_Allies & Enemies:_\n_-_ Characters rarely managing to enter eternal fire\n_-_ Summons from guardian traps counting as regular statues in some cases\n_-_ Rare cases where ranged allies would refuse to target nearby enemies\n_-_ Various rare cases where characters might stack on each other\n_-_ Albino rats causing bleed when hitting for 0 damage\n_-_ Necromancers being able to summon through crystal doors\n_-_ Giant necromancers summoning skeletons into doorways\n_-_ Goo Immediately using its pump up attack if a previous pump up was interrupted by sleep"
      }
    ],
    "source": "v1_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.buffs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Ring of Wealth",
        "body": "I'm making a few improvements to the ring of wealth, mainly to make it more worth upgrading:\n\n_-_ Now gives a rare drop every 0-20 kills, up from every 0-25\n_-_ Now gives an equipment drop every 5-10 rare drops, down from every 4-8\n_-_ Equipment drops are now guaranteed to be at least level 1/2/3/4/5/6 at ring level 1/3/5/7/9/11, up from 1/3/6/10/15/21\n\nTo limit the effectiveness of farming for a long time to stack up two highly upgraded rings of wealth, the level for equipment drops is based on your most powerful wealth ring, and a second one can only boost the level by another +1 at most."
      },
      {
        "title": "Wand of Transfusion",
        "body": "I'm boosting the wand of transfusion's damage scaling versus undead enemies slightly:\n\n_-_ Damage vs. undead scaling up to 1-2 per level, from 0.5-1"
      },
      {
        "title": "Telekinetic Grab",
        "body": "I'm enhancing the value of telekinetic grab a bit for users with multiple thrown weapons:\n\n_-_ Now grabs all items at a location or stuck to an enemy, not just the first one."
      },
      {
        "title": "Annoying Curse",
        "body": "A very critical buff has been given to the annoying curse:\n\n_-_ Added 5 new regular dialogue lines, for 10 total\n_-_ Added 3 additional new lines that trigger rarely"
      }
    ],
    "source": "v1_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.nerfs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Scroll of Antimagic",
        "body": "Antimagic now also suppresses the positive effects of rings and artifacts while it is applied to the hero."
      }
    ],
    "source": "v1_X_Changes"
  },
  {
    "title": "v1.3",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v1_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released July 6th, 2022\n_-_ 105 days after Shattered v1.2.0\n\nv1.3.0 was largely a followup update to v1.2, with an emphasis on adding features that better fleshed out the game for all the new players on desktop platforms.\n\nThe headline feature for this update was the addition of custom seeds, daily runs, and a new scoring system for them to make use of. Prior to this update the scoring system was totally based on depth reached and treasure collected, rather than actual performance during the run. A better score system gave players a better way to measure their performance, against themselves or other players.\n\nv1.3.0 also introduced a new much harder ascension challenge. Prior to this ascending was mostly a chore with no real increase to difficulty. With more challenge and a score bonus for doing it, players finally had a reason to try to ascend instead of ending the game on floor 26."
      },
      {
        "title": "Seeded Runs!",
        "body": "_It's now possible to enter a custom seed when starting a new game!_\n\nSeeds are used to determine dungeon generation, and two runs with the same seed and game version will produce the exact same dungeon to play though.\n\nIf you don't enter a custom seed, the game will use a random one to generate a random dungeon, just like it did prior to this update.\n\nNote that only players who have won at least once can enter custom seeds, and games with custom seeds are not eligible to appear in rankings."
      },
      {
        "title": "Daily Runs!",
        "body": "_Every day there is a specific seeded run that's available to all players!_\n\nThe daily run makes it easy to compete again friends or other folks on the internet, without having to coordinate and share a specific seed.\n\nThe game does keep track of your previous daily scores, but at the moment there is no leaderboard. You must win at least once to have access to daily runs."
      },
      {
        "title": "New Score System!",
        "body": "_The game's scoring system has been overhauled to go along with seeded runs and dailies!_\n\nThe score system now factors in a bunch of new criteria like exploration, performance during boss fights, quest completions, and enabled challenges. This should make score a much better measure of player performance.\n\nA score breakdown page has also been added to the rankings screen. This page even works for old games, and retroactively applies the challenge bonus!"
      },
      {
        "title": "Harder Ascension Route!",
        "body": "_A bunch of adjustments have been made to the ascension route to make it a proper challenge!_\n\nEnemies will get much stronger as you ascend, and it's impossible to teleport back up or flee and avoid all combat. Expect to have to work a little bit more for an ascension win!"
      },
      {
        "title": "UI/UX Improvements!",
        "body": "_Several UI and UX Improvements have been made for desktop and mobile users_\n\n_-_ The settings menu has been adjusted with a few new and rearranged options.\n_-_ Added radial menus for controller users, and redid default controller bindings.\n_-_ Added a quickslot swapper option for mobile portrait users.\n_-_ Keyboard and controller key bindings now have separate windows\n_-_ Added a few new key/button bindings actions"
      },
      {
        "title": "New Badges!",
        "body": "_14 new badges have been added to the game!_\n\n_-_ Five of these badges are 'high score' badges, meant to tie into the new score system.\n_-_ Another five of these badges are 'boss challenge' badges, which each require you to defeat a boss in a particular way.\n_-_ Four new 'cause of death' badges have also been added, which should be a little trickier than the existing ones.\n\nSeveral of these badges are on the harder end, in particular the final high score and boss challenge badge should be a real challenge, even for veteran players."
      },
      {
        "title": "Curse Redesigns",
        "body": "_Three of the most annoying curses have been replaced or redesigned, and two more have been adjusted._\n\n_- Fragile_ has been replaced by _explosive,_ which builds power and then explodes!\n_- Wayward_ has been redesigned to sometimes apply an accuracy reducing debuff, instead of always reducing accuracy.\n_- Exhausting_ has been replaced by _dazzling,_ which can blind both the attacker and defender.\n\n_Anti-entropy_ and _sacrifice_ have also been nerfed (i.e. made less harsh), look at the nerfs section for more details on that."
      }
    ],
    "source": "v1_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Scroll of Metamorphosis",
        "body": "The scroll of metamorphosis has been adjusted to allow more of the game's talents to work with its effect.\n\nSeveral talents that were previously exempt from being chosen by the scroll now have alternative effects that let them be used by any hero.\n\nThese alternative effects only appear when getting these talents via metamorphosis."
      },
      {
        "title": "Badge Changes",
        "body": "I'm making several changes to existing badges, based on feedback and data from Steam players:\n\n_-_ Several gold tier badges have been bumped up to platinum tier to better reflect their difficulty\n_-_ The 'grim reaper' badge has been bumped up to gold tier, from silver\n\n_-_ The master and grandmaster 'monsters hunter' and 'treasure hunter' badges have been made more difficult\n_-_ The alchemist badges have been rebalanced to start out easier and end up harder\n\n_-_ The 'dungeoneer' badges have been made easier to unlock with wins or games played. The master and grandmaster versions still require a lot of games played though."
      },
      {
        "title": "Buff and Spell Icons",
        "body": "Several buffs have been given icons when they didn't have any, or have had their icons adjusted to prevent icon duplication. This should improve buff clarity in a few cases, and ensure that two active buffs can never have the exact same icon (recolored icons are still present though).\n\nA few new overhead spell effects have been added as well."
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "_-_ Updated translations, translator credits, and added a new language: Dutch!\n_-_ Made the Huntress a bit easier to unlock again\n_-_ Dreamfoil has been renamed to Mageroyal, to better fit its lack of sleeping functionality since 1.2\n_-_ Updated various code dependencies\n_-_ Made major internal changes in prep for quest improvements in v1.4\n_-_ Added a slight delay to chasm jump confirmation window, to prevent mistaps\n_-_ Progress is now shown for badges that need to be unlocked with multiple heroes\n_-_ Multiple unlocked badges can now be shown at once\n_-_ Various minor tweaks to item and level generation to support seeded runs\n_-_ Keys now appear on top of other items in pit rooms"
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed\n_-_ Various minor textual and visual bugs\n_-_ Final boss's summons being slightly weaker than intended when badder bosses is enabled\n_-_ Great crab not blocking right after loading a save\n_-_ Exploits that could force DM-300 to dig outside of its arena\n_-_ Various 'cause of death' badges not being awarded if death occurred with an ankh.\n_-_ Wraiths from spectral necromancers not always dying when the necromancer dies\n_-_ The mystical charge talent giving more charge than intended\n_-_ Ring of might HP bonus not applying in specific cases\n_-_ Stones of blink disappearing if they fail to teleport\n_-_ Beacon of returning not working at all in boss arenas\n_-_ Earthen guardian not being immune to poison, gas, and bleed\n_-_ Transmogrified enemies awarding exp when the effect ends\n_-_ Gateway traps being able to teleport containers"
      }
    ],
    "source": "v1_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.buffs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Armor Ability Buffs",
        "body": "_- Endure_ damage bonus increased to 1/2 of damage taken from 1/3\n\n_- Wild Magic_ base wand boost and max boost increased by 1\n_- Fire Everything_ now has a 25% chance per point to let a wand be usable 3 times\n_- Conserved Magic_ no longer lets a wand be usable 3 times, now grants a chance for wild magic to take 0 turns instead\n\n_- Elemental power_ boost per point up to 25%, from 20%\n_- Reactive Barrier_ shielding per point up to 2.5, from 2, and max targets now increases by 1 per point.\n\n_- Shadow Clone_ now costs 35 energy, down from 50. Initial HP down to 80 from 100\n_- Shadow Blade_ damage per point up to 8%, from 7.5%\n_- Cloned Armor_ armor per point down to 12%, from 15%\n\n_- Eagle Eye_ now grants 9 and 10 vision range at 3 and 4 points\n_- Go for the Eyes_ now cripples at ranks 3 and 4\n_- Swift Spirit_ now grants 2/4/6/8 dodges, up from 2/3/4/5"
      },
      {
        "title": "Wand Preservation",
        "body": "Only one isolated talent change in this update:\n\n_- Wand Preservation_ chance to preserve at +1 reverted to 67% from 50%, still grants 1 arcane resin if it fails to preserve"
      },
      {
        "title": "Crystal Path Rooms",
        "body": "Loot from crystal path rooms (the rooms with a sequence of 3 crystal doors) has been buffed to make their value closer to other crystal key rooms."
      },
      {
        "title": "Alchemy Item Buffs",
        "body": "I'm giving woolly bomb's a big buff to help make them more distinct from other sheep-spawning items:\n\n_- Woolly Bombs_ now summon sheep for 200 turns, or 20 turns during boss fights, up from 12-16 turns. However, sheep no longer totally prevent bosses from summoning minions.\n\nI've given some alternative functions to three darts that would previously only help allies:\n\n_- Holy Dart_ turns of bless reverted to 30 from 100, now heavily damages undead or demonic enemies, instead of blessing them\n\n_- Adrenaline Dart_ turns of adrenaline reverted to 10 from 30, now cripples enemies for 5 turns, instead of giving them adrenaline\n\n_- Cleansing Dart_ now clears positive buffs from enemies, and causes them to start wandering (note that they may immediately re-aggro if they are close enough)"
      }
    ],
    "source": "v1_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.nerfs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Armor Ability Nerfs",
        "body": "Along with several armor ability buffs, two have received energy cost nerfs, mainly to reduce the uptime of positioning/escape abilities. Some compensation buffs have been given for the energy cost change as well:\n\n_- Heroic Leap_ energy cost up to 35 from 25\n_- Body Slam_ now adds 1-4 base damage per point in talent\n_- Impact Wave_ now applies vulnerable for 5 turns, up from 3\n_- Double jump_ energy cost reduction increased by 20%\n\n_- Smoke Bomb_ energy cost up to 50 from 35\n_- Smoke Bomb_ max range up to 10 from 6"
      },
      {
        "title": "Curse Nerfs",
        "body": "Two of the most harsh curses have been nerfed (i.e. made better for the player):\n\n_- Anti-Entropy_ now spreads less fire to the player, and freezes all adjacent tiles instead of just the enemy.\n\n_- Sacrifice_ now more heavily scales on current HP, bleeding for a bit more at high health, and very little at medium to low health."
      },
      {
        "title": "Floor 16 Adjustments",
        "body": "Floor 16's spawn rates have been adjusted:\n\nGhouls up to 60% from 40%\nElementals down to 20% from 40%\nWarlocks unchanged at 20%\n\nThis is to help smooth over a slight difficulty spike on that floor."
      }
    ],
    "source": "v1_X_Changes"
  },
  {
    "title": "v1.2",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v1_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released March 23rd, 2022\n_-_ 103 days after Shattered v1.1.0\n\nv1.2.0 focused on a number of improvements to try and make Shattered play just as well for desktop users as it does for phone users. While these changes weren't perfect right at launch, they played a major role in making Shattered feel like more than a mobile port and helped it have a successful launch on Steam.\n\nOne big change for desktop users that's external to the game itself was native executables. Previously Shattered's desktop version required a separate installation of Java to run. After v1.2.0, I started making versions of Shattered with built-in Java instead. This meant that most users could just download the game and run it, much nicer.\n\nv1.2.0 also included a variety of little additions and tweaks. Most of them are self-explanatory, but the badge additions in particular were timed with the game's release on Steam so they could tie into steamworks achievements and give newer players a little more to do."
      },
      {
        "title": "Desktop Enhancements and Steam Release!",
        "body": "_Shattered Pixel Dungeon has received a bunch of new features in preparation for its release on Steam!_\n\nThese features include:\n_-_ A new main UI for larger displays, which places the inventory in the main game screen\n_-_ Full controller support, including button bindings and an analog stick cursor.\n_-_ Better keyboard controls, including combining keys to move diagonally.\n_-_ Better mouse support, including hover tooltips and right-click menus.\n_-_ Two additional quickslots on the new UI, and on mobile UI if there is enough space.\n_-_ Integration with Steamworks for achievements and cloud sync.\n\nUsers on mobile devices will be able to benefit from most of these features as well! (some feature require a large enough display)"
      },
      {
        "title": "Special Rooms Additions!",
        "body": "_Six new special rooms have been added!_\n\nTwo of these rooms (and one existing room) use new crystal doors, which let you see through them before you find a crystal key to unlock them.\n\nThree of these rooms include new terrain hazards, which will require the right tools to get past.\n\nThe final new room is the sacrificial room from the original Pixel Dungeon! It returns with a few tweaks to its mechanics and loot (sorry, no scroll of wipe out)."
      },
      {
        "title": "Armband Rework!",
        "body": "_The Master Thieves' Armband has been reworked!_\n\nThis rework focuses on giving the armband usefulness outside of shops. You can now use it to steal from enemies as well as shopkeepers, and it gains charge as you gain exp, instead of when you collect gold."
      },
      {
        "title": "New Badges!",
        "body": "_Badges now have names, and 8 new badges have been added!_\n\nThese new badges are all part of the existing series badges (e.g. defeat X enemies), and primarily exist around the gold badge level.\n\nThe 'games played' badges have also been adjusted to unlock either on a large number of games played, or a smaller number of games won."
      },
      {
        "title": "New Boss Music!",
        "body": "_Each of the game's five bosses now have their own music track!_\n\nJust as before, these tracks are all composed by Kristjan Harristo, check the about scene for more details on them.\n\nAll of the boss tracks take cues from the region tracks, but add enough to be more than simple remixes."
      }
    ],
    "source": "v1_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "_-_ Reduced cases of multiple rooms that require a solution potion per floor\n_-_ Reduced the huntress unlock requirement\n_-_ Adjusted the secrets level feeling to be less harsh\n\n_-_ Added a 'new game' and 'menu' button after game over\n_-_ Made the blinking behaviour of the journal button easier to notice\n_-_ quickslot placement is now preserved when items are transmuted\n_-_ Improved the depth display to include icons for level feelings\n_-_ Added an icon next to depth display showing enabled challenges\n_-_ Made surprise attack VFX a bit more obvious\n_-_ Improved the resilience of the game's save system\n\n_-_ Added a new language: Galician!\n_-_ Removed the Catalan translation as it was below 70% complete"
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed:\n_-_ Various rare cases of save corruption on Android\n_-_ Various minor textual and visual errors\n\n_-_ Various rare cases where the hero could perform two actions at once\n_-_ Rare cases where the Freerunner could gain momentum while freerunninng\n_-_ Gladiator's parry move not cancelling invisibility or time freeze\n_-_ Assassinate killing enemies right after they were corrupted by a corrupting weapon\n_-_ Player being able to self-target with assassinate ability\n_-_ Exploits involving corruption and the 13th armor ability\n\n_-_ Various rare cases where giant enemies could enter enclosed spaces\n_-_ On-hit effects still triggering when the great crab blocks\n_-_ Corruption debuff affecting smoke bomb decoy\n_-_ Character mind vision persisting after a character dies\n_-_ Dwarf King not being targeted by wands or thrown weapons while on his throne"
      }
    ],
    "source": "v1_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.buffs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Recipe Cost Reductions",
        "body": "I've made a bunch of cost adjustments to alchemy recipes to help counteract energy becoming more expensive after v1.1.0:\n\n_- Bomb Recipe_ energy costs down across the board\n\n_- Infernal, Blizzard, and Caustic Brew_ energy costs down by 1\n\n_- Telekinetic Grab_ energy cost down to 2 from 4, liquid metal cost reduced to 10 from 15\n_- Phase Shift_ energy cost down to 4 from 6\n_- Wild Energy_ energy cost down to 4 from 6\n_- Beacon of Returning_ energy cost down to 6 from 8\n_- Summon Elemental_ energy cost down to 6 from 8\n_- Alchemize_ energy cost down to 2 from 3"
      },
      {
        "title": "Alchemy Buffs",
        "body": "Several recipes have also been buffed, in addition to the cost reductions:\n\n_- Scroll of Foresight_ duration up to 400 from 250\n_- Scroll of Dread_ now grants 1/2 exp for defeated enemies\n_- Potion of Shrouding Fog_ gas quantity increased by 50%\n\n_-_ Items and effects which create water now douse fire\n\n_- Caustic Brew_ damage per turn increased by 1\n_- Infernal and Blizzard Brew_ now start their gas in a 3x3 AOE\n_- Shocking Brew_ AOE up to 7x7 from 5x5\n\n_- Phase Shift_ now stuns whatever it teleports\n_- Summon Elemental_ quantity up to 5 from 3, elemental's stats now scale with depth, and elementals can be re-summoned\n_- Aqua Blast_ now acts like a geyser trap, quantity down to 8 from 12\n_- Reclaim Trap_ quantity up to 4 from 3\n_- Curse Infusion_ now boosts highly levelled gear by more than +1, quantity up to 4 from 3.\n_- Recycle_ quantity up to 12 from 8, cost up to 8 from 6"
      },
      {
        "title": "Dart Buffs",
        "body": "While they don't tie into v1.1.0's energy changes in particular, I am also handing out several buffs to tipped darts:\n\n_- Rot Dart_ uses increased to 5 from 1\n_- Adrenaline Dart_ duration up to 30 from 10\n_- Shocking Dart_ damage now slightly scales with depth\n_- Poison Dart_ damage scaling increased\n_- Sleep Dart_ is now _Cleansing Dart_, makes allies immune to debuffs for several turns\n_- Holy Dart_ duration up to 100 from 30\n_- Displacing Dart_ now much more consistently teleports enemies away"
      },
      {
        "title": "Talent Buffs",
        "body": "I'm handing out a few buffs to help better balance the Mage's T2 talents and the Rogue's class-based T3 talents. I'm also making one bugfix that counts as a buff:\n\n_- Energizing Upgrade_ charge boost up to 4/6, from 3/5\n_- Wand Preservation_ chance at +1 reduced to 50%, but now grants 1 arcane resin if it fails to preserve\n_- Wand Preservation_ max uses up to 5 from 3\n_- Empowering Scrolls_ now grants +3 on the next 1/2/3 wand zaps\n\n_- Light Cloak_ charging rate boosted to 25%/50%/75%, from 17%/33%/50%\n\n_- Shared Upgrades_ bugfixed to give the bonus damage stated in the description, instead of slightly less."
      }
    ],
    "source": "v1_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.nerfs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Alchemy Nerfs",
        "body": "v1.2.0 is mostly about alchemy buffs, but a few alchemy items have had their power reduced as well:\n\n_- Magical Infusion_ energy cost up to 4 from 3\n_- Holy Bomb_ bonus damage reduced to 50% from 67%\n_- Goo Blob and Metal Shard_ energy value reduced to 3\n_- Alchemize_ quantity in shops reduced by 1\n\nWhile not a direct alchemy item nerf, I've also made some of the final bosses' fists less susceptible to certain mechanics:\n_- Soiled Fist_ is now immune to burning, but the grass it generates still burns\n_- Burning Fist_ is now immune to freezing, but it can still be chilled\n_- Rotting and Rusted Fists_ now take less damage from retribution, grim, and psionic blast"
      },
      {
        "title": "Dreamfoil",
        "body": "Dreamfoil has always had great utility as a debuff-cleanser, and with the recent addition of stones of deep sleep its enemy sleeping functionality was feeling a bit unnecessary:\n\n_- Dreamfoil_ no longer puts enemies into magical sleep\n\nSleep darts (made from dreamfoil) have also been changed into cleansing darts to go along with this change. These darts will make an ally temporarily immune to harmful effects."
      },
      {
        "title": "Talent Nerfs",
        "body": "I'm making a few talent nerfs to better balance the Mage's T2 talents, and to pull in the power of the Berserker a little:\n\n_- Shield Battery_ shielding per charge down to 4%/6%, from 5%/7.5%\n\n_- Endless Rage_ max rage boost reduced to 10%/20%/30% from 15%/30%/45%\n_- Enraged Catalyst_ proc rate boost reduced to 15%/30%/45% from 17%/33%/50%"
      }
    ],
    "source": "v1_X_Changes"
  },
  {
    "title": "v1.1",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v1_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released December 10th, 2021\n_-_ 115 days after Shattered v1.0.0\n\nv1.1.0 was the start of Shattered's alchemy system actually doing the job it was supposed to do way back in v0.7.0. Previously alchemical energy sort of sat on top of the alchemy system and acted as a hard cap on how many 'powerful' recipes the player could use in a run. Thanks to v1.1.0's changes, energy replaced specific ingredients in a huge number of recipes, which made the system massively more flexible. Lots of specific alchemy items also received big buffs or redesigns, making them much more worthwhile to create.\n\nThis update also included new region-specific music tracks composed by Kristjan Haaristo! Kristjan was actually a fan of Shattered before working on the music and contacted me about potentially adding new tracks. I feel extremely fortunate to have been able to work with people that are just as passionate about Shattered as I am."
      },
      {
        "title": "Alchemical Energy Overhaul",
        "body": "_The role of Alchemical Energy in the alchemy system has been totally overhauled!_\n\nEnergy is now a resource that the player carries with themselves, like gold. The game also generates much less energy for free, but more can be created by scrapping consumable items.\n\nMany recipes have been adjusted to compensate for this. Exotic potions and scrolls now require energy instead of seeds/stones, and several of them have been buffed or totally redesigned (see buffs and changes sections for more details).\n\nOther recipes have received relatively minor changes for now (mostly energy cost tweaks), but I'll likely be giving them more attention soon in future updates.\n\nThis repositions energy as the primary driving force for alchemy, and should make the system both more flexible and better at recycling consumables the player doesn't want into ones that they do."
      },
      {
        "title": "New and Reworked Spells",
        "body": "While this update mostly focused changes on exotic potions and scrolls, there are _two new spells, and one totally redesigned spell:_\n\n_Summon Elemental_ requires fresh embers and an arcane catalyst. It can be used to summon a friendly elemental to fight for you, and can even be powered up with other items!\n\n_Telekinetic Grab_ requires some liquid metal and an arcane catalyst. It can be used to grab items remotely, even thrown items that are stuck to an enemy!\n\n_Alchemize_ has been totally redesigned. It now only requires an arcane catalyst, and is used to convert items into gold or alchemical energy on the go. I'm really hoping this spell helps with inventory management.\n\nBecause of the redesign to alchemize, the merchant's beacon and magical porter are made mostly redundant and have been removed from the game. Shops now sell a few uses of alchemize instead."
      },
      {
        "title": "more new music!",
        "body": "_The game now has a music track for each of the five dungeon regions!_\n\nJust like the remastered tracks from v1.0.0, they are all composed by Kristjan Harristo, check the about scene for more details on them.\n\nEach of these tracks use a similar variable looping method to the sewers track, to try and reduce repetitiveness.\n\nThere have also been some small tweaks made to the existing sewers and title theme tracks."
      }
    ],
    "source": "v1_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Exotic Reworks",
        "body": "Several exotic potions and scrolls have been redesigned to be more powerful and worth using:\n\n_- Potion of Holy Furor_ is now _Potion of Divine Inspiration_, which gives bonus talent points.\n_- Potion of Adrenaline Surge_ is now _Potion of Mastery_, which reduces the strength requirement of one item by 2.\n\n_- Scroll of Petrification_ is now _Scroll of Dread_, which causes enemies to flee the dungeon entirely.\n_- Scroll of Affection_ is now _Scroll of Siren's Song_, which permanently makes an enemy into an ally.\n_- Scroll of Confusion_ is now _Scroll of Challenge_, which attracts enemies but creates an arena where you take reduced damage.\n_- Scroll of Polymorph_ is now _Scroll of Metamorphosis_, which lets you swap out a talent to one from another class."
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "_-_ Item drops and special room spawns are now more consistent. Getting loads of the same item is now much less likely.\n_-_ Items present on boss floors are now preserved if the hero is revived from an unblessed ankh\n_-_ Teleport mechanics now work on boss levels\n_-_ Traps that teleport no longer work on items in chests or similar containers\n_-_ Rewards from piranha and trap rooms now always appear in chests\n\n_-_ Tipped darts can now be transmuted and recycled\n_-_ Thrown weapons no longer stick to allies\n_-_ Liquid metal production from upgraded thrown weapons now caps at +3"
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed:\n_-_ Various minor/rare visual and textual errors\n_-_ Cases where pausing/resuming the game at precise moments would cancel animations or attacks\n_-_ Endure damage reduction applying after some specific other damage-reducing effects\n_-_ Unblessed ankh resurrection windows disappearing in some cases\n_-_ Lucky enchantment rarely not trigger in some cases\n_-_ Artifacts spawning upgraded from golden mimics\n_-_ Unblessed ankh revival cancelling corpse dust curse\n_-_ Unstable spellbook letting the player select unidentified scrolls\n_-_ Desktop version not working correctly with FreeBSD\n_-_ Liquid metal being usable on darts\n_-_ Teleportation working on immovable characters in some cases\n_-_ Various quirks with thrown weapon durability\n_-_ Rare cases where ghouls would get many extra turns when reviving\n_-_ Magical infusion not preserving curses on armor\n_-_ Vertigo and teleportation effects rarely interfering"
      }
    ],
    "source": "v1_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.buffs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Exotic Buffs",
        "body": "Some exotic potions and scrolls have received more minor buffs, and not total redesigns:\n\n_- Potions of Storm Clouds, Shrouding Fog, and Corrosion_ initial gas AOE up to 3x3 from 1x1\n_- Potion of Shrouding Fog_ now only blocks enemy vision\n_- Potion of Corrosion_ starting damage increased by 1\n_- Potion of Magical Sight_ vision range up to 12 from 8\n_- Potion of Cleansing_ now applies debuff immunity for 5 turns\n\n_- Scroll of Foresight_ now increases detection range to 8 (from 2), but lasts 250 turns (from 600)\n_- Scroll of Prismatic Image_ hp +2 and damage +20%"
      },
      {
        "title": "Artifact Buffs",
        "body": "The _Alchemist's Toolkit_ has received some minor changes to go along with the energy system adjustments:\n_-_ Toolkit indirectly buffed by energy now being more valuable\n_-_ Energy required to level up toolkit halved, kit can now be levelled anywhere\n_-_ Toolkit warmup is now based on time, and gets faster as it levels up\n_-_ Toolkit can now be used when enemies are near\n\nThe _Horn of Plenty_ is getting a change to increase its flexibility, and to make it better synergize with food eating talents:\n_-_ The horn now has a 'snack' option that always consumes 1 charge\n_-_ To counterbalance this, the total number of charges and charge speed have been halved, but each charge is worth twice as much as before.\n\nI'm giving a mild buff to the _Dried Rose_ to fix an odd inconsistency where it was better to kill the ghost off than let them heal:\n_-_ Ghost HP regen doubled, to match the roses recharge speed (500 turns to full HP)"
      },
      {
        "title": "Berserker",
        "body": "The berserker is getting a small QOL buff to make it easier to hold onto rage in combat:\n\n_-_ Rage now starts expiring after not taking damage for 2 turns, instead of immediately."
      },
      {
        "title": "Talent and Ability Buffs",
        "body": "Talent and ability balance is becoming more stable now, but I've still got a few buffs to hand out, some are quite significant:\n\n_- Wild Magic_ Charge cost reduced to 25, from 35.\n_- Spirit Hawk_ Duration up to 100 turns, from 60.\n\n_- Empowering Scrolls_ now lasts for 2 wand zaps, up from 1.\n_- Light Cloak_ now grants 16.6% charge speed per rank, up from 13.3%\n_- Shrug it Off_ now caps damage taken at 20% at +4, up from 25%."
      }
    ],
    "source": "v1_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.nerfs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Mage's Staff",
        "body": "The reduction to the Mage's starting melee damage in v1.0.0 had a good effect on his early game winrate, but it's still notably higher than other heroes. So, I'm nudging his early melee power down one more time:\n\n_- Mage's Staff_ base damage reduced to 1-6 from 1-7."
      },
      {
        "title": "Assassin",
        "body": "The Assassin is doing very well right now, especially after the power boost he can receive from smoke bomb or death mark. I'm scaling back his core power a little to try and reign him in a bit:\n\n_-_ Preparation bonus damage at power level 1/2/3/4 reduced to 10/20/35/50%, from 15/30/45/60%"
      },
      {
        "title": "Double Jump",
        "body": "Just one talent/ability nerf this time! I'm scaling double jump back a bit to put it more in line with the other heroic leap talents:\n\n_-_ Charge cost reduction now caps at 50%, down from 60%\n_-_ The warrior must now jump again within 3 turns, down from 5\n\nI'll likely making more balance tweaks (including nerfs) to abilities and talents in the future, but at the moment double jump is the only major standout."
      }
    ],
    "source": "v1_X_Changes"
  },
  {
    "title": "v1.0",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v1_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released August 17th, 2021\n_-_ 71 days after Shattered v0.9.3\n_-_ 316 days after Shattered v0.9.0\n_-_ A bit more than 7 years after v0.1.0!\n\n_That's right, the big v1.0.0!_ In this update Shattered switched to the industry standard _major.minor.patch_ version naming scheme. Prior to this Shattered's first version number was always 0, and patches were appended as letters. Rather than jumping all the way from v0.9.3 to v10.0.0, I opted to reset Shattered back to v1.0.0 for this update. This was done both for tidiness, and to signal another new era in Shattered's development.\n\nI actually originally intended for this update to be v0.9.4, but a requirement by Apple forced me to change the versioning scheme just before the full release. In retrospect, I'm extremely glad that this update became v1.0.0. While it wasn't the largest update content-wise, I can think of no better time for v1.0 than the update where Shattered first released as a paid product."
      },
      {
        "title": "iOS Release!",
        "body": "_Shattered Pixel Dungeon is now available on the iOS App Store!_\n\nAfter years of requests, Shattered is finally available on Apple devices! The iOS version of the game will release in lockstep with the Android version moving forward, with some small variance due to different update approval processes.\n\nNote that the iOS version costs $5, but comes with some supporter features built-in. I have no plans to make any changes to the monetization of the Android version."
      },
      {
        "title": "new music!",
        "body": "_The game's music tracks has been remastered!_\n\nThe new music is composed by Kristjan Harristo, check the about scene for more details on them. Currently we have only replaced the existing tracks, but we are working on tracks for each of the dungeons regions as well!\n\nThe new in-game track in particular is also an experiment in variable music looping. The track has an intro and a main segment and can play the main segment once or twice before looping back to the intro. This makes the track notably less repetative, and we intend to use similar techniques in other tracks."
      },
      {
        "title": "new alchemy recipes!",
        "body": "Two new alchemy recipes have been added! They're focused on helping you recycle thrown weapons and wands that you don't want to use.\n\n_Liquid metal_ lets you sacrifice thrown weapons to repair other ones.\n\n_Arcane resin_ lets you sacrifice a wand to upgrade other low level wands.\n\nA new page has been added to the alchemy guide for these recipes, and it's now possible to find later guidebook pages in the prison."
      },
      {
        "title": "new traps",
        "body": "Two new traps have been added! They are both less common traps that have a higher potential to be helpful.\n\n_Geyser traps_ convert surrounding terrain to water and throw back anything near them.\n\n_Gateway traps_ are a special teleportation trap which never expire, and always teleport to the same location.\n\nAll teleportation traps now also affect characters and items next to them."
      },
      {
        "title": "new player experience improvements",
        "body": "_The adventurer's guidebook is now the Tome of Dungeon Mastery!_\n\nThis is partly as a reference to the tome of mastery, which I removed in the previous update, and partly because the game's tutorial functionality has been improved.\n\nGuidebook pages are now a bit shorter and more plentiful, and some of them are now given to the player right at the start of the game. These automatic pages are suggested to the player to read at crucial moments. This way the guidebook does a better job of highlighting info right when it's needed."
      },
      {
        "title": "spectral necromancers",
        "body": "A new rare variant has been added for necromancers: _Spectral Necromancers!_\n\nThese necromancers don't care for skeletons, and prefer to summon a bunch of wraiths instead! Dealing with their horde might be tricky, but you'll be rewarded with a scroll of remove curse."
      },
      {
        "title": "new ankh mechanics",
        "body": "_Regular Ankhs_ have been totally redesigned, and now give the player a chance to save all of their equipment! Be careful though, you'll have to fight your way back to your lost gear.\n\n_Blessed Ankhs_ have received comparatively minor changes. In addition to the resurrection effect, these ankhs now also give the player 3 turns of invulnerability. This should help give players a moment to heal up after being revived."
      }
    ],
    "source": "v1_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "runestones",
        "body": "All Scrolls now produce 2 runestones, instead of some scrolls producing 3. The stones that used to be given in higher quantities have received buffs in compensation:\n\n_- Stone of Intuition_ can now be used a second time if the guess was correct.\n_- Stone of Flock_ AOE up to 5x5 from 3x3, sheep duration increased slightly.\n_- Stone of Deepened Sleep_ is now stone of deep sleep, instantly puts one enemy into magical sleep.\n_- Stone of Clairvoyance_ AOE up to 20x20, from 12x12.\n_- Stone of Aggression_ duration against enemies up 5, now works on bosses, and always forces attacking.\n_- Stone of Affection_ is now stone of fear, it fears one target for 20 turns."
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "_-_ Various tech and stability improvements.\n_-_ Increased the minimum supported Android version to 4.0, from 2.3.\n_-_ Game versions that use github for update checking can now opt-in to beta updates within the game.\n\n_-_ Item renaming functionality has been moved to within the item info window.\n_-_ Various minor UI improvements to the intro, welcome and about scenes.\n_-_ Adjusted settings windows, removed some unnecessary elements.\n_-_ Added info buttons to the scroll of enchantment window\n_-_ Armor with the warrior's seal on it now states max shielding.\n_-_ Bonus strength is now shown separately from base strength.\n\n_-_ Improved the exit visuals on floor 10.\n_-_ Becoming magic immune now also cleanses existing magical buffs and debuffs.\n_-_ Traps that spawn visible or that never deactivate can no longer appear in enclosed spaces"
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed:\n_-_ Various rare crash bugs\n_-_ Various minor visual and text errors\n_-_ damage warn triggering when hero gains HP from being hit\n_-_ various rare bugs involving pitfall traps\n_-_ disarming traps opening chests\n\n_-_ various minor errors with electricity effects\n_-_ soul mark not working properly on low HP enemies with shielding\n_-_ various rare errors with shadows buff\n_-_ errors with time freeze and inter-floor teleportation mechanics\n_-_ rooted characters not being immune to knockback effects\n_-_ time stasis sometimes not preventing harmful effects in its last turn.\n\n_-_ wands losing max charge on save/load in rare cases\n_-_ magical infusion clearing curses\n_-_ dewdrops stacking on each other in rare cases\n_-_ exploding skeletons not being blocked by transfusion shield in rare cases\n_-_ rare incorrect interactions between swiftthistle and golden lotus\n_-_ Rings not being renamable if they weren't IDed"
      }
    ],
    "source": "v1_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.buffs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Armor Ability Buffs pt.1",
        "body": "Based on balance data and feedback, I'm making a bunch of buffs and adjustments to armor abilities and their related talents!\n\n_- Endure_ bonus damage conversion rate up to 1/3 from 1/4.\n\n_- Striking Wave_ effectiveness increased by 20%.\n_- Shock Force_ now actually adds 20% damage per level as stated. Previously it only added 15%.\n\n_- Wild Magic_ now boosts wand levels, instead of overriding them.\n_- Conserved Magic_ now has a chance to give each wand a 3rd shot.\n_- Conserved Magic_ charge cost reduction down to 33/55/70/80% from 44/69/82/90%.\n\n_- Elemental Blast_ base damage increased to 15-25 from 10-20.\n_- Elemental Power_ now boosts power by 20% per level, up from 15%.\n\n_- Remote Beacon_ range per level increased to 4, from 3."
      },
      {
        "title": "Armor Ability Buffs pt.2",
        "body": "_- Shadow Clone_ now follows the hero at 2x speed.\n_- Shadow Blade_ damage per level increased to 7.5% from 6.25%.\n_- Cloned Armor_ armor per level increased to 15% from 12.5%.\n\n_- Spirit Hawk_ evasion, accuracy, and duration increased by 20%.\n_- Swift Spirit_ now gives 2/3/4/5 dodges, up from 1/2/3/4.\n_- Go for the Eyes_ now gives 2/4/6/8 turns of blind, up from 2/3/4/5.\n\n_- Spirit Blades_ effectiveness increased by 20%."
      },
      {
        "title": "Wooly Bomb",
        "body": "As stones of flock were buffed, I thought it was only fair to give woolly bombs some compensation buffs as well:\n\n_-_ AOE size up to 9x9 from 5x5\n_-_ Sheep duration up to 12-16 from 8-16"
      }
    ],
    "source": "v1_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.nerfs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Mage's Staff",
        "body": "The Mage continues to do too well in the early game since the talent changes in v0.9.1. Rather than weakening his talents and other magical abilities more, I've decided to make him more reliant on them instead by reducing his melee damage.\n\n_- Mage's Staff_ base damage reduced to 1-7 from 1-8."
      },
      {
        "title": "Armor Ability Nerfs",
        "body": "I focused mostly on buffs this update, but a few abilities and talents do need to be scaled back a little:\n\n_- Double Jump_ charge cost reduction down to 20/36/50/60%, from 24/42/56/67%.\n\n_- Telefrag_ self damage increased to a flat 5 per level.\n\n_- Smoke Bomb_ max range reduced to 6 tiles from 8.\n_- Body Replacement_ armor reduced to 1-3 per level, from 1-5.\n_- Hasty Retreat_ turns of haste/invis reduced to 1/2/3/4 from 2/3/4/5\n_- Shadow Step_ charge cost reduction down to 20/36/50/60%, from 24/42/56/67%.\n\n_- Double Mark_ charge cost reduction down to 30/50/65/75%, from 33/55/70/80%.\n\n_- 13th armor ability_ now only lasts for 6 turns, but also no longer prevents EXP or item drops. I'm trying to retain the ability's core theme while making it a bit less effective at totally removing enemies.\n_- resistance talent_ damage reduction reduced to 10/19/27/35%, from 10/20/30/40%."
      }
    ],
    "source": "v1_X_Changes"
  },
  {
    "title": "v0.9.3",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v0_9_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released June 7th, 2021\n_-_ 101 days after Shattered v0.9.2\n\nv0.9.3 was the largest talent addition yet, with over 50 total talents and 9 new armor abilities! Armor abilities were another thing that I always intended to work with the talent system. They now fit in as a bit of an equivalent to subclasses with their own customization options both from talents and the abilities themselves. These talents also heavily impact the power of their respective armor abilities, meaning that the same ability can be quite different depending on which talents you choose to upgrade.\n\nThis update also included Shattered's second new challenge! Badder bosses was rattling around in my head ever since the release of v0.8.0, as I knew it would be very easy to make stronger versions of each of the new boss encounters that weren't just based on higher stats. Badder bosses was well received while still managing to be distinct from hostile champions. Hostile champions is a bit more random and can apply anywhere, whereas badder bosses is consistent in its effect but only applies during specific fights."
      },
      {
        "title": "Armor abilities and T4 Talents!",
        "body": "_Hero armor abilities have been totally overhauled, featuring 13 abilities and 40 T4 talents!_\n\nAfter the defeating the fourth boss, the player now gets to choose between one of three abilities for each hero. Armor abilities also charge much faster, and can be further improved via tier four talents!\n\nEach armor ability has three talents, plus one charge-speed talent that's shared between them. These talents all take up to 4 points, and there are up to 10 points available in tier 4, for levels 21-30."
      },
      {
        "title": "New Challenge!",
        "body": "A new challenge has been added: _Badder Bosses!_\n\nThis challenge is a followup to Hostile Champions in a lot of ways, making the dungeon's bosses much stronger, instead of the enemies. Early bosses like Goo are only a touch tougher, but lategame bosses are quite a lot more deadly!\n\nTo go along with this challenge, I've also made a few targeted tweaks to regular boss mechanics:\n_- Goo's_ pump up attack is now easier to dodge around terrain and doesn't highlight cells that Goo can't attack.\n_-_ Regeneration in _Goo's_ boss fight now can't be farmed indefinitely by letting Goo heal.\n_- Tengu_ can now throw bombs at his own feet.\n_- Yog's_ fists now seek the hero out when they're wandering.\n_- Yog's_ fists are now immune to sleeping effects."
      }
    ],
    "source": "v0_9_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Dungeon Changes",
        "body": "I'm making some slight tweaks to level sizes and layouts, to make the game overall a little shorter, and to put a bit more emphasis on the final region:\n\n_-_ Standard room count down by roughly 10/20/15/15/5%, for each region\n_-_ Connection room frequency down by ~25%\n\nOverall levels should now be a little smaller than they were before v0.9.1.\n\nI'm also fixing a couple levelgen oddities while I'm here:\n\n_-_ Entrance and Exit rooms now cannot directly connect to each other.\n_-_ Reduced chance for 3+ enemies to appear near each other on floor 1.\n_-_ Increased the minimum size of pit rooms, to prevent wraith fights in 3x3 spaces."
      },
      {
        "title": "Hero Changes",
        "body": "I've made several changes to hero starting items and the process of powering up your hero:\n\n_Gameplay Changes:_\n_-_ All heroes now start with a velvet pouch. This should make sewers inventory management a bit smoother.\n\n_Thematic Changes:_\n_-_ The _Dew Vial_ has been replaced with a _waterskin_. The waterskin has the same functionality, and all heroes start with one.\n_-_ The _Tome of Mastery_ has been replaced by _Tengu's Mask_. The mask has the same functionality, but fits better thematically.\n_-_ The _Armor Kit_ has been replaced by _Dwarf King's Crown_. The crown has the same functionality, but fits better thematically.\n\n_Interface Changes:_\n_-_ Overhauled the hero info window, and added a button for it in the ingame hero menu.\n_-_ Overhauled the subclass selection interface, now much more informative."
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "_-_ Quickslotting a bag or long-pressing the inventory now shows a quick-use windows!\n_-_ Added quickslot actions for some items that were missing them\n_-_ Bags can now appear in the rankings\n\n_-_ Long pressing now uses the system long-press time (default 0.5 sec).\n_-_ Google Play Games and sharing gameplay data can now be enabled separately.\n\n_-_ Deactivating the cloak of shadows no longer takes time.\n_-_ Runestones now press tiles when they are thrown.\n_-_ The hero can now collect dew on stairs, even if they are at full HP.\n_-_ Improved the functionality for allies following the hero into locked boss arenas.\n\n_-_ Improved the descriptions of combo abilities\n_-_ Added dev commentary for v0.6.0-v0.6.5\n_-_ The Unstable Spellbook now greys out scrolls that have already been fed to it.\n_-_ Added visible cooldowns for some talent effects.\n_-_ Improved icons for several existing talents.\n_-_ Added little icons to the titles of various windows."
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed:\n_-_ Various rare crash issues\n_-_ Various minor VFX/SFX/text issues\n_-_ Various exploits caused by window stacking and multitaps\n_-_ Resting causing time to pass faster at high framerates\n_-_ Errors when zooming with mouse and keyboard keys\n\n_-_ Thief's Intuition not working in rare cases\n_-_ Berries rarely appearing in hero's remains\n_-_ Assassin blink using incorrect distance values\n_-_ Light cloak not causing cloak to charge in some cases\n_-_ Nature's aid talent not working with fadeleaf\n_-_ Restored nature talent rooting allies\n_-_ Rejuvenating steps triggering while levitating\n_-_ AOE from crush combo move being blocked by chasms\n_-_ Blocking enchant and barkskin only applying to the hero\n_-_ Ghost hero not saying anything when the hero dies\n_-_ Various rare AI bugs with Ghost hero"
      }
    ],
    "source": "v0_9_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.buffs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Demon Spawner Buffs",
        "body": "I'm making a few tweaks to demon spawner mechanics to increase the overall difficulty of the demon halls, to help compensate for the new abilities:\n\n_-_ Demon spawners no longer result in overall lower enemy density in the demon halls\n_-_ EXP awarded for defeating a demon spawner down to 15 from 25."
      },
      {
        "title": "Yog Fist Buffs",
        "body": "I'm also making some tweaks to Yog's two weakest fists, again to increase overall difficulty:\n\n_-_ Burning Fist now evaporates water 20% more often\n_-_ Bleed damage taken by Rotting Fist reduced by 10%"
      },
      {
        "title": "Talent Buffs",
        "body": "I'm making changes to a bunch of talents that were underperforming in v0.9.2:\n\n_- Strongman_ redesigned. Now grants 8/13/18% bonus str, rounded down.\n_- Berserking Stamina_ bonus shield increased to 25/50/75%, from 16/33/50%.\n_- Cleave_ turns of combo increased to 15/30/45 from 10/20/30.\n\n_- Energizing Upgrade_ charge granted up to 3/5 from 2/3.\n_- Empowering Scrolls_ no longer has a timer.\n_- Empowered Strike_ damage bonus up to 25/50/75% from 20/40/60%.\n_- Necromancer's Minions_ proc chance up to 13/27/40% from 10/20/30%.\n\n_- Light Cloak_ charge speed up to 13/27/40% from 10/20/30%.\n_- Enhanced Lethality_ boosted at high levels of preparation.\n\n_- Nature's Bounty_ is now more consistent in how it drops berries.\n_- Shared Upgrades_ damage boost increased to 10/20/30% from 7/12/20%."
      }
    ],
    "source": "v0_9_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.nerfs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Talent Nerfs",
        "body": "I'm also scaling back some talents that were overperforming in v0.9.2:\n\n_- Improvised Projectiles_ cooldown up to 50 turns from 30.\n\n_- Backup Barrier_ shield down to 3/5 from 4/6.\n_- Ally Warp_ range down to 2/4/6 from 3/6/9.\n_- Soul Siphon_ effectiveness down to 13/27/40% from 15/30/45%.\n\n_- Bounty Hunter_ gold increased by 50%, but it now has a 25% chance to activate per level of preparation.\n\n_- Rejuvenating Steps_ now starts producing furrowed grass after not gaining exp for a while.\n_- Barkskin_ redesigned. Now grants 50/100/150% of your level in barkskin, which fades every turn."
      }
    ],
    "source": "v0_9_X_Changes"
  },
  {
    "title": "v0.9.2",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v0_9_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released February 26th, 2021\n_-_ 78 days after Shattered v0.9.1\n\nv0.9.2 added the first tier of talents that were applicable through the later stages of the game. This is where the talent system really started to feel like it was deepening existing character customization systems in the game, rather than being tacked on top of them. It was always my intention for talents to work with subclasses as well, as there were lots of little subclass-level effects that could be fun but couldn't fit into their own full subclass. Talents give these mechanics a place to exist that compliments the game's existing systems.\n\nThese talent additions also gave me balance room to give some help to weaker enemies and also better balance the various subclasses. Subclasses that were already a bit strong got some of their innate powers moved to talents, whereas other subclasses got entirely new effects via the talent system. The Gladiator and freerunner in particular got more wide-reaching changes for both balance and design reasons."
      },
      {
        "title": "Tier Three Talents!",
        "body": "_32 new talents have been added that span levels 13 to 20!_\n\nThese talents are a bit different than the previous tiers. They require 3 points each, are balanced to encourage specialization, and vary based on class and subclass!\n\nThere is one more tier of talents left to be implemented, currently slated for v0.9.3. This tier will span levels 21-30, and will interact with an existing mechanic..."
      },
      {
        "title": "Gladiator",
        "body": "I've made a variety of changes to _the Gladiator_ to make combo moves more interesting, flexible, and easier to build to:\n\n_-_ Combo is no longer reset on 2 misses, but misses also no longer reset combo time.\n_-_ Combo time increased to 5 turns from 4.\n_-_ Combo moves can now be selected, instead of only the strongest one being available.\n_-_ Combo moves have been redesigned around new flexibility and easier combo building."
      },
      {
        "title": "Freerunner",
        "body": "I've redesigned _the Freerunner_'s main benefit to make it require more thought and give more visible power:\n\n_-_ Freerunner still builds momentum by moving, but this does nothing on its own.\n_-_ Freerunner can now activate momentum to start freerunning.\n_-_ Freerunner has 2x movespeed and bonus evasion while freerunning.\n_-_ Freerunning lasts for up to 20 turns, based on amount of momentum.\n_-_ There is a cooldown after freerunning before momentum can be build again."
      }
    ],
    "source": "v0_9_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Other Subclass Changes",
        "body": "Several subclasses have received more minor changes due to the addition of talents. Primarily subclass abilities that used to be innate are now talents:\n\n_- Berserker:_ Rage increasing past 100% has been moved to a talent, berserking has been nerfed but can be buffed back up via a talent.\n\n_- Warlock:_ Gaining satiety from soul mark, and soul mark triggering from other characters have both been moved to talents.\n\n_- Assassin:_ Instakill threshold and blink range are both nerfed, but can be buffed back up via talents.\n\n_- Warden:_ Barkskin and bonus durability on darts have both been moved to talents.\n\n_- Sniper:_ Bonus vision range has been moved to a talent."
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "_-_ Descriptions have been added for warden plant effects.\n_-_ Improvements have been made to wand descriptions. They now include descriptions of some hidden stats and battlemage effects.\n\n_-_ Renamed items no longer include their enchantment or glyph in their name.\n\n_-_ Added Greek language support\n_-_ Developer commentary has been added to the changelog for updates from v0.1.0 to v0.5.0.\n\n_-_ Using darts with a crossbow now helps identify that crossbow.\n_-_ Sungrass healing now interrupts hero resting when it expires\n_-_ Characters now awaken from regular sleep if they are debuffed\n\n_-_ Improved the reward UI from the wandmaker's quest\n_-_ Reduced the intensity of white flash effects, should help photosensitive users\n_-_ The hero now hovers while idling if they are levitating, instead of appearing to stand"
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed:\n_-_ various rare crash bugs\n_-_ various rare errors with levelgen\n_-_ rare cases where caves fissure rooms weren't navigable\n\n_-_ Yog's visibility penalty not persisting on save/load\n_-_ various errors with DM-300\n_-_ newborn fire elemental not dropping embers in rare cases\n_-_ evil eyes not dropping items correctly\n_-_ golden lotus being corruptable\n_-_ rare cases where retreating characters would fail to run.\n_-_ giant flying enemies not able to move over chasms\n_-_ large characters getting pushed into enclosed spaces in rare cases.\n\n_-_ frozen/cooked meat not stacking in rare cases\n_-_ Warrior's seal not applying to cursed armor when it has a cursed glyph\n_-_ Ethereal Chains pulling a rooted hero\n_-_ Cloak of Shadows spending an extra charge on save/load\n_-_ kinetic enchantment ignoring enemy shields\n_-_ regrowth bombs placing plants in incorrect locations"
      }
    ],
    "source": "v0_9_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.buffs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Midgame Enemies",
        "body": "I have given some milder buffs out to enemies in the prison and caves, to help compensate for talents making the hero more powerful. These buffs are targeted at helping out the least lethal enemies, rather than making strong enemies even more oppressive:\n\n_- Necromancers:_ Max HP up to 40 from 35, evasion up to 14 from 13.\n_- Tengu:_ Max HP up to 200 from 160, ranged accuracy up to 20 from 18, melee accuracy down to 10 from 12.\n\n_- Bats:_ Damage up to 5-18 from 5-15\n_- DM-200s:_ HP up to 80 from 70, evasion up to 12 from 8.\n_- DM-300:_ Can now use abilities when being attacked by heroes it cannot see."
      },
      {
        "title": "Lategame Enemies",
        "body": "I have given some more substantial buffs to weaker enemies in the dwarven city and demon halls, again to compensate for talents:\n\n_- Elementals:_ damage up to 20-25 from 16-26.\n_- Golems:_ HP up to 120 from 100, evasion up to 15 from 12, damage up to 25-30 from 15-35.\n\n_- Ripper Demons:_ Damage up to 15-25 from 12-25.\n_- Succubi:_ Damage up to 25-30 from 22-30.\n_- Scorpios:_ HP up to 110 from 95, damage up to 30-40 from 26-36."
      },
      {
        "title": "Hostile Champions",
        "body": "I've made another round of tweaks to the Hostile Champions challenge to make it more consistent and a bit harder overall:\n\n_-_ Champion spawn rate up to 1/8 from 1/10.\n_-_ Rather than having a 1/8 chance per enemy, the game now guarantees that every 8th enemy is a champion. This should make champion spawn rates much more consistent.\n_-_ Removed champion enemy caps, no longer needed now that spawning is more consistent."
      },
      {
        "title": "On-Upgrade Talents",
        "body": "T2 talents are doing very well overall, but I'm handing out a buff to each on-upgrade talent as they're a bit weak and aren't picked often:\n\n_- Energizing Upgrade_ staff charges increased to 2/3 at +1/+2, up from 1/2 at +1/+2.\n_- Mystical Upgrade_ cloak of shadows charges increased to 2/3 at +1/+2, up from 1/2 at +1/+2."
      }
    ],
    "source": "v0_9_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.nerfs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Cloak of Shadows",
        "body": "The Rogue is now consistently performing best out of all the classes after the buffs talents gave him in v0.9.1 and v0.9.0. I'm taking this opportunity to scale back his ability to evade enemies a bit:\n\n_- the Cloak of Shadows_ now grants 4 turns of invisibility per charge, down from 5.\n_- the Assassin's_ preparation mechanic has been adjusted to compensate for this."
      },
      {
        "title": "Chalice of Blood",
        "body": "With artifact charging getting a bit easier to get a hold of, I'm adjusting how the chalice of blood scales when it grants bonus HP from artifact charging:\n\n_- the Chalice of Blood_ now grants more HP per turn with artifact charging based on its level, instead of based on dungeon depth.\n_-_ This scaling occurs in the same way as how the chalice scales up health regen. The max heal per turn is unchanged at 5."
      },
      {
        "title": "Nature's Aid",
        "body": "I'm nudging nature's down slightly as it is currently the strongest T1 talent by a fair margin:\n\n_- Nature's Aid_ turns of barkskin reduced to 3/5 at +1/+2, from 4/6 at +1/+2."
      }
    ],
    "source": "v0_9_X_Changes"
  },
  {
    "title": "v0.9.1",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v0_9_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released December 11th, 2020\n_-_ 68 days after Shattered v0.9.0\n\nv0.9.1 continued on the momentum of v0.9.0, adding a new tier of talents spanning the mid game. These talents were a lot more satisfying for players to use, as they were able to more significantly shape gameplay when compared to the early game talents added in v0.9.0.\n\nI also became a lot more sure that I was making the right call by splitting the talent system into multiple updates. v0.9.1 was released quickly, more than doubled the number of talents, and made a bunch of crucial improvements to the talents added in v0.9.0. Had I released the entire system in one go then these sorts of growing pains would have stuck around for much longer.\n\nv0.9.1 also includes the first major changes to level generation since v0.6.2! While the same base algorithms are still used to lay levels out, v0.9.1 made overall level structures more chaotic and varied, which really helped individual layouts feel more unique."
      },
      {
        "title": "Tier Two Talents!",
        "body": "_A second tier of talents has been added, including twenty new talents spanning levels 7-12!_\n\nThe second talent tier is similar to the first, but talent powers are much less focused on the early game. Expect effects that are useful all game long.\n\nLook forward to tier 3 of the talent system coming in v0.9.2, which will span levels 13-20."
      },
      {
        "title": "Levelgen Improvements!",
        "body": "_The game's level generation system has received a number of improvements!:_\n\n_-_ A new region specific room has been added to each dungeon region, 5 in total.\n_-_ Three new level feelings have been added: large, secrets, and traps.\n_-_ The level layout system now creates much more varied layouts based on more shapes.\n_-_ Adjacent rooms can now be merged in many more cases.\n_-_ Several existing room types have received small tweaks and improvements."
      }
    ],
    "source": "v0_9_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Huntress and Rogue Adjustments",
        "body": "The _Huntress and Rogue_ have both received some adjustments to their innate powers:\n\n_-_ Bonus thrown weapon durability is no longer an innate huntress power, it is now a talent.\n_-_ Short-range mind vision is no longer an innate huntress power, it is now a talent.\n\n_-_ The Rogue no longer causes the game to spawn slightly more secret rooms. Instead secret room generation has been slightly increased for all heroes, and the Rogue has talents that help him find these secrets."
      },
      {
        "title": "Tier One Talent Changes",
        "body": "Several _tier one talents_ have been changed based on feedback and gameplay data:\n\n_- Test Subject_ now triggers on identifying any item, but the healing it grants has been halved.\n\n_- Energizing Meal_ is now a T2 talent. In T1 it has been replaced by _Empowering Meal_, which grants bonus damage on wand zaps.\n_- Tested Hypothesis_ now triggers on identifying any item. It now also grants a small amount of recharging, instead of shielding.\n_- Energizing Upgrade_ is now a T2 talent. In T1 it has been replaced by _Backup Barrier_, which gives a small shield when the Mage's staff runs out of charge.\n\n_- Rationed Meal_ has been removed. It is replaced by _Cached Rations_, which allows the Rogue to find bonus food.\n_- Mending Shadow_ has been reworked. It is now _Protective Shadows_, which grants the Rogue shielding.\n\n_- Invigorating Meal_ is now a T2 talent. In T1 it has been replaced by _Nature's Bounty_, which allows the Huntress to find berries in grass."
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "_-_ Statue grid rooms now appear in the Dwarven City, rather than the Prison.\n_-_ Pillar rooms now appear in the Prison, rather than the Dwarven City.\n\n_-_ Improved blacksmith logic when upgraded item is also equipped\n_-_ Stones of intuition can now be used on rings.\n_-_ Elixir of honeyed healing now triggers on-eat talents and satiates 150 turns of hunger, up from 90.\n_-_ The Mage's staff is no longer automatically set to max charges when imbuing a new wand.\n_-_ Frozen carpaccio can now burn like mystery meat\n\n_-_ Necromancers now damage enemies if their summoning position is totally blocked\n_-_ Piranha are no longer invulnerable to electricity and frost"
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed:\n_-_ Various minor audiovisual errors\n_-_ Various rare crash and freeze bugs\n_-_ Targeting errors with projecting bow and ethereal chains\n_-_ Curse infusion not awarding item level badge\n_-_ Talisman gaining charge while cursed\n_-_ Artifacts rarely losing levels when transmuted\n_-_ Hourglass spawning sand when unidentified or cursed\n_-_ Various rare errors with shops\n_-_ Scrolls of teleportation spending a turn when they fail\n_-_ Tengu getting extra turns on game load in rare cases\n_-_ Various errors with DM-300\n_-_ Dwarf King and some Yog fists rarely taking negative damage\n_-_ Warlocks not having capped health potions drops\n_-_ Large characters entering tunnels when vertigoed\n_-_ Rare AI issues when paths are blocked"
      }
    ],
    "source": "v0_9_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.buffs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Battlemage",
        "body": "I'm making a variety of adjustments to the _Battlemage_ to make him a more compelling choice vs. the Warlock, and to improve some wands that don't work as well for him as the Warlock:\n\n_-_ Staff charge granted on-hit increased to 0.5 from 0.33\n\n_- Staff of Magic Missile_ on-hit now gives all wands 0.5 charge, up from 0.33\n\n_- Staff of Transfusion_ on-hit now triggers when enemy is charmed\n_- Staff of Transfusion_ on-hit now grants a shield in addition to a free shot on allies\n\n_- Staff of Frost_ on-hit now has a chance to trigger at lower amounts of chill, still guaranteed at 10+ turns.\n\n_- Staff of Living Earth_ on-hit now grants 33% of damage as armor, up from 25%.\n\n_- Staff of Regrowth_ on-hit now triggers if the hero or enemy are standing in grass.\n_- Staff of Regrowth_ on-hit now grants herbal healing, instead of spawning grass."
      },
      {
        "title": "Wand of Transfusion",
        "body": "The _Wand of Transfusion_ is currently in an odd place, where it is not very useful as a general wand, but is GREAT when heavily upgraded by the warlock. I'm making a few adjustments so that its power is less polarized, and to make it hopefully more useful when combined with allies:\n\n_-_ Starting charges increased to 2, from 1\n_-_ Shield per-hit adjusted to 5+lvl from 5+2*lvl\n_-_ Self-damage reduced to 5% of max HP, from 10% max HP\n_-_ Damage from allies no longer cancels charm effect"
      },
      {
        "title": "Ring of Energy",
        "body": "The _Ring of Energy_ is doing better after being buffed to apply to artifacts, but there is still room to make its effect stronger without making it overpowered:\n\n_-_ Bonus artifact charging increased from 10% to 15%"
      }
    ],
    "source": "v0_9_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.nerfs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Hearty Meal",
        "body": "_Hearty Meal_ is currently the strongest tier one talent in the game, so I'm deepening the missing health requirement slightly to make its power a bit harder to access:\n\n_-_ Now grants 2/3 healing when hero is below 50% health, down from 3/5\n_-_ The full 3/5 heal is still available if the hero is below 25% health"
      },
      {
        "title": "Cave Spinner",
        "body": "I'm pulling down the damage of _Cave Spinners_ slightly to address player frustration:\n\n_-_ Melee damage down to 10-20 from 10-25"
      }
    ],
    "source": "v0_9_X_Changes"
  },
  {
    "title": "v0.9.0",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v0_9_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released October 5th, 2020\n_-_ 61 days after Shattered v0.8.2\n_-_ 173 days after Shattered v0.8.0\n\nv0.9.0 was the beginning of Shattered's second new gameplay system! The talent system was primarily designed to address consistent feedback that leveling up wasn't very satisfying. I wanted talents to deepen character customization and give the player a reason to feel excited about levelling up.\n\nI opted to split the talent system over multiple updates, rather than implement it all at once. This mean that v0.9.0 had an impressively short dev time of just two months, although it also meant that the talent system was pretty barebones to start.\n\nThis update also included Shattered's first new challenge! The goal of hostile champions was to increase overall difficulty by adding new mechanics to the game, instead of removing them. This worked out very well, and led to a followup challenge addition just a couple of updates later."
      },
      {
        "title": "Hero Talents!",
        "body": "_A new gameplay system has been added!_\n\nAs you play the game and level up, you now unlock points to spend on hero talents. These talents have a range of effects, from stat adjustments to triggered effects to full on abilities!\n\nTalents are split into tiers, and to start only the first tier is available, which covers levels 1 to 6. More talents will be added soon!\n\nPreviously I would have spent many more months on v0.9.0 and released the entire system in one update, but I'm changing up my strategy and splitting these big updates into smaller parts."
      },
      {
        "title": "Hostile Champions!",
        "body": "A new challenge has been added: _Hostile Champions!_\n\nUnlike most other challenges, this one focuses on amping up the difficulty of the dungeon, rather than removing tools from the player. Give it a try if you've unlocked challenges, and you might find some particularly nasty enemies in the dungeon!"
      },
      {
        "title": "Badge Visuals",
        "body": "The badges screen now shows which badges are locked, rather than just using a generic 'locked badge' visual.\n\nBadges now have different border colors based on their difficulty (bronze, silver, gold, platinum, diamond), and are ordered based on these colors."
      }
    ],
    "source": "v0_9_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Hero balance adjustments",
        "body": "The _Warrior, Mage, and Huntress_ are getting some balance tweaks to offset their new talents:\n\nThe _Warrior and Mage_ no longer have innate on-eat effects, these are replaced by their food-based talents.\n\nThe _Warrior's_ base max shielding has been reduced from 2 to 1, to compensate for his shielding talent.\n\nThe _Mage_ no longer has an innate wand identification effect, this is replaced by his wand identification talent.\n\nThe _Huntress'_ studded gloves have had their base damage reduced to 1-5 from 1-6, to compensate for her damage-dealing talent."
      },
      {
        "title": "Existing Challenges",
        "body": "Some existing challenges have been tweaked to reduce the number of items that they remove from the game:\n\n_On Diet_ no longer restricts food, but instead causes all food to be 1/3 as effective at satiating hunger.\n\n_Faith Is My Armor_ no longer restricts the hero to cloth armor, but instead heavily reduces the blocking power of all armor above cloth.\n\n_Pharmacophobia_ no longer removes health potions, but instead makes them poisonous to the player."
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "_-_ Unidentified scrolls can now be used to make runestones! You won't know what stones you'll get until you brew the scroll, but the scroll will be retroactively identified.\n\n_-_ Reduced hero unlock requirements.\n\n_-_ Added HP numbers to the player's health bar.\n_-_ Tweaked some interface visuals to be more rounded.\n\n_-_ Spider webs are now flammable, and can be shot through by fireblast.\n_-_ The reclaim trap spell can no longer be dropped when a trap is stored in it. This prevents an exploit.\n_-_ Items gained from secret mazes are now known to be uncursed."
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed:\n_-_ Various visual errors\n_-_ Various rare crash bugs\n_-_ Various rare game freeze bugs\n_-_ Back button closing the game in hero select\n_-_ Issues with touch input on Android 11 when gestures are enabled\n_-_ Crystal mimics escaping when they are still visible\n_-_ Shadows buff being cancelled by enemies seen via mind vision\n_-_ Aqua blast occasionally not stunning\n_-_ Errors with turn spending when talisman is used\n_-_ Newborn elemental not dropping its quest item for overlevelled heroes\n_-_ Spinners shooting webs though walls\n_-_ Elastic enchantment closing doors when used with spirit bow\n_-_ Shopkeepers buying items worth 0 gold\n_-_ Duplicate artifacts in rare cases"
      },
      {
        "title": "Wand of Frost",
        "body": "This is actually a bugfix, but I'm listing it separately for clarity. In v0.8.2 the _wand of frost_ is listed as losing 6.67% damage per turn of chill, to a max of -50%. This is not what was implemented however, and the wand instead lost 3.33% per turn to a max of -30%. This has now been corrected and the wand performs as listed in the 0.8.2 changelog."
      }
    ],
    "source": "v0_9_X_Changes"
  },
  {
    "title": "v0.8.2",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v0_8_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released August 6th, 2020\n_-_ 40 days after Shattered v0.8.1\n\nv0.8.2 was another followup to v0.8.0 in terms of game content. The dust was beginning to settle though and so fewer major balance changes were needed when comparing to v0.8.1.\n\nThe one major content change was the addition of a fifth equip slot! This was something that I  probably should have done when I initially added artifacts all the way back in v0.2.0. The extra slot both reduced competition between ring and artifacts and allowed for all sorts of new and interesting item builds. v0.8.0 also made the game harder overall, so giving the player an extra equip slot was a nice counterbalance.\n\nLastly, v0.8.2 included a crucial UI addition: an in-game news feed! I've always tried to be communicative to players who reach out to me, but lots of people will just passively wait for news to come to them. The news UI has made it possible for me to effectively communicate with everyone, not just players to seek me out."
      },
      {
        "title": "Fifth Equipment Slot!",
        "body": "_An extra slot has been added for rings/artifacts_, bringing the total number of equip slots up to 5!\n\nThe player can now equip _one ring, one artifact, and one ring or artifact._ The third slot doesn't allow equipping three of the same type of item.\n\nI'm hoping this change will reduce the amount that these two item types compete with each other, and also opens up some interesting new build possibilities!"
      },
      {
        "title": "Ingame News Feed",
        "body": "_A news feed has been added to the game's main menu!_\n\nThis feed pulls in blog posts from ShatteredPixel.com, and displays then within the game. It will also notify players when new posts are available.\n\nI've wanted to improve my communication with the game's playerbase for quite a while, and this is a huge step in that direction."
      },
      {
        "title": "Ring of Energy",
        "body": "With the changes to equipment slots, I've taken the opportunity to buff and expand the _Ring of Energy_ a bit:\n\n_-_ Ring of Energy wand recharge boost down to 20% from 30%\n_-_ Ring of Energy now increases artifact recharge speed by 10%"
      }
    ],
    "source": "v0_8_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Interface Improvements",
        "body": "Several of the game's interfaces have been substantially improved:\n\n_-_ The title screen has received major layout changes. It now has links to the new news screen, and no longer has buttons cluttering the corners\n\n_-_ The supporter interface now has its own dedicated scene and improved visuals\n\n_-_ The settings window has been expanded with additional options for new and existing functionality\n\n_-_ Icons have been added to pages of the adventurer's guidebook\n\n_-_ Various minor tweaks/improvements to other interfaces"
      },
      {
        "title": "Google Play Functionality",
        "body": "Several Improvements have been made to Google Play-specific functionality:\n\n_-_ Shattered now supports Android instant app and instant game functionality, which lets new users try the game without installing it\n\n_-_ Google Play Games is now much smarter about when it prompts the player to sign in if they have already enabled it\n\n_-_ Google Play Games now prompts new users to sign in if they already have Google Play Games installed\n\n_-_ Journal sync is now supported by Google Play Games functionality"
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "_Balance:_\n_-_ Bleed from gripping/flashing traps reduced, but they are also affected less by armor.\n_-_ All effects which cancel invisibility and time freeze now fully resolve before they cancel invis/freeze.\n_-_ Swarm intelligence no longer triggers from allies, and no longer affects magically slept enemies.\n_-_ Evil eyes are no longer immune to terror\n_-_ Thrown potions no longer cleanse ooze/fire from enemies\n_-_ Strength Potions, Upgrade Scrolls, and items which use them are now considered unique and are immune to burn/freeze\n_-_ Enemies now cannot spawn near to the player, even if they are out of the player's view\n_-_ Ranged traps will now prefer to shoot visible targets over invisible ones"
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed:\n_-_ Various rare crash/freeze errors\n_-_ Various audiovisual errors\n_-_ Multiple of the same artifact spawning in the same run\n_-_ Talisman of Foresight taking no time to scry\n_-_ Talisman of Foresight not gaining exp in some cases\n_-_ Bees refusing to retarget when target is invulnerable\n_-_ Blast wave throwing enemies that move after being damaged\n_-_ Wand of Warding healing sentries for more than intended\n_-_ Wand of regrowth overriding existing plants/grass\n_-_ Corrupting enchant attempting to corrupt dead enemies\n_-_ Magic missile charge buff working incorrectly in specific cases\n_-_ Large enemies rarely appearing in enclosed spaces\n_-_ Player being able to drop corpse dust\n_-_ Remains in pit rooms rarely not being haunted when they contain cursed items\n_-_ Wandmaker rarely spawning ontop of traps"
      }
    ],
    "source": "v0_8_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.buffs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Ring of Wealth",
        "body": "The _Ring of Wealth_ is doing better after its buff/rework in v0.8.1, but it's still the weakest ring when upgraded. I'm making some more tweaks to improve its upgrade scaling, and put more emphasis on its new rare drops:\n\n_-_ Regular drop chance boost down to 20% from 25%\n_-_ Now gives a rare drop every 0-25 kills, down from 0-30\n_-_ Rare drops are now an equip every 4-8 times, down from 5-10\n_-_ Equip drop minimum upgrade now increments at +1/3/6/10/15, from +1/4/9/16/25"
      },
      {
        "title": "Wand of Blast Wave",
        "body": "Based on feedback and balance data, I'm making some further adjustments to knockback effects and the _Wand of Blast Wave_:\n\n_-_ Knockback effects now only close doors if they originate from a melee attack\n_-_ Wand of blast wave base damage down to 1-3 from 1-5\n_-_ Damage from knockback collision doubled\n_-_ Stun from knockback collision adjusted to 1+dist/2, from dist/2-dist\n\nThis should fix the usability disparity of knockback between melee and ranged, make stunning more consistent, give another slight buff to elastic/repulsion, and boost blast wave at higher levels without also making it much stronger at +0/+1."
      },
      {
        "title": "Wand of Fireblast",
        "body": "While I'm happy with how consistent its new cone logic is, the _Wand of Fireblast_ lost a bit of its chaotic firepower in v0.8.1. So I'm giving it some of that back:\n\n_-_ Fireblast can now trickshot just like other wands along the center of its cone\n_-_ Fireblast now bursts open doors and goes through them\n_-_ Increased Fireblast's range to 5/7/9 from 4/6/8"
      },
      {
        "title": "Various Wand Buffs",
        "body": "I'm buffing a few wands as a followup to the changes made in v0.8.1:\n\nThe _Wand of Warding_ is in a much better spot, but could still use a slight boost, so I'm increasing the efficiency of its sentries:\n_-_ Sentry HP up to 35/54/84, from 30/48/70\n_-_ Upgrade heal up to 19/30, from 18/22\n_-_ Regular heal up to 9/12/16, from 8/10/15\n\n_- Wand of Lightning_ self damage down to 0.5x from 0.67x\n\n_- Wand of Magic Missile_ can now empower other wands of magic missile (but this does not create an empower loop)"
      }
    ],
    "source": "v0_8_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.nerfs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Quarterstaff",
        "body": "Along with the nerfs other defense-granting weapons got in v0.8.1, I'm also toning down the _Quarterstaff_ a bit:\n\n_-_ Quarterstaff blocking down to 0-2 from 0-3"
      },
      {
        "title": "Flail",
        "body": "The _Flail_ is currently performing a bit too well, so I'm deepening its accuracy downside a bit:\n\n_-_ Flail accuracy penalty up to 20% from 10%"
      },
      {
        "title": "Wand of Regrowth",
        "body": "The _Wand of Regrowth_ is currently doing well when heavily upgraded, and EXTREMELY well when lightly upgraded. To address this, I'm pulling some power out of its basic plant and grass generation, and putting a bit more into the golden lotus:\n\n_-_ Grass per zap down to 3.67+lvl/3 from 3.5+lvl/2\n_-_ Plant spawn chance down to 100%/67%/33% from 200%/100%/50%\n_-_ Seedpod/dewcatcher chance down to 50%/33%/16% from 100%/50%/0%\n_-_ Lotus lifespan adjusted to 25+3*lvl, from 4*lvl \n25 -> 40 at +5, 75 -> 70 at +15)\n_-_ Lotus plant longevity buff adjusted to 40% + 4%/lvl from 25% + 5%/lvl\n(50% -> 60% at +5, still 100% at +15)"
      },
      {
        "title": "Wand of Frost",
        "body": "The _Wand of Frost_ is doing a bit too well after its recent buff, so I'm stepping it back just a bit:\n\n_-_ Damage reduction per turn of frost up to 6.67% from 5%\n_-_ Damage reduction now caps at 10 turns of frost (~50% dmg reduction)"
      }
    ],
    "source": "v0_8_X_Changes"
  },
  {
    "title": "v0.8.1",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v0_8_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released June 27th, 2020\n_-_ 72 days after Shattered v0.8.0\n\nIn terms of game content v0.8.1 was mostly a followup to v0.8.0. There were a lot of items that needed to be buffed or nerfed as a result of all the boss and enemy changes. I also took this as an opportunity to make a few item reworks. A few of the new boss and enemy mechanics were also adjusted based on balance data and player feedback.\n\nThis update had some pretty big additions aside from game content though, with hero splash art and new sound effects! The splash art in particular was a long time coming, I first approached Aleksandar about them in 2016! While new game content is perhaps more exciting, these presentation improvements were a really important addition to Shattered, especially when it comes to enticing new players to try the game."
      },
      {
        "title": "New Hero Select!",
        "body": "The game's hero select screen has been completely overhauled, and how shows off the heroes in more detail than ever before.\n\nThe new hero select features a minimal UI that retains all the old functionality while trying to keep out of the way as much as possible. The centerpiece of hero select is now the heroes themselves, who are depicted with _new detailed splash arts_ by Aleksandar Komitov! _Make sure check out their credits listing in the new about page!_"
      },
      {
        "title": "Sound Effects",
        "body": "_15+ new sound effects_ have been added to the game, courtesy of Celesti! _Make sure check out their credits listing in the new about page!_\n\nThese sounds cover movement, combat, and a bunch of miscellanious situations:\n_-_ Grass now crunches underfoot (extra loud if it's tall grass), and solid floors now have a more solid sound.\n_-_ The default hitsound has been remastered, and weapons can now produce slashing, stabbing, or crushing sounds.\n_-_ Bows, crossbows, and projectile wands have new shooting/hitting sounds.\n_-_ A new heavy impact sound plays when you land a surprise attack, and a new blocking sound when damage is negated by parrying or shields.\n_-_ Some misc sounds have also been added for: gas spewing, chains being thrown, magical effects charging up, and the player being hit to low health.\n\nI've also remastered the title and ending music tracks to improve their quality and volume."
      },
      {
        "title": "Item and Buff Icons",
        "body": "_Buff icons now have a new fading behaviour_ that much more accurately communicates how much of their duration is left. Several duplicated buff icons have also been recolored so they are distinct.\n\n_Item icons have been added to rings!_ To accommodate this, item icons now appear in the top-right of an item's inventory slot. Several existing item icons have also been improved."
      },
      {
        "title": "Talisman of Foresight",
        "body": "The _Talisman of Foresight_ has received a rework to make its active ability more useful and interactive!\n\nA few changes have been made to passive trap detection:\n_-_ Talisman no longer gains EXP from the hero finding secrets\n_-_ 'uneasy' status no longer lingers when traps aren't in range\n_-_ Passive charge speed at max level reduced by 33%\n\nThe talisman's scry active ability has been redesigned:\n_-_ Scry now projects outward in a cone, in a direction and distance of the player's choice.\n_-_ Everything within scry's range is revealed, including the map, secrets, and enemies/items.\n_-_ The player gets temporary mind vision on revealed enemies/items.\n_-_ The talisman gains exp based on what it reveals. Secrets are worth the most EXP.\n_-_ As the talisman levels, max scry distance and mind vision duration increase."
      },
      {
        "title": "Wand of Regrowth",
        "body": "The _Wand of Regrowth_ has been reworked, with the goal of making it useful for more than just farming:\n\n_-_ Initial charges increased to 2 from 1.\n_-_ Regrowth now attacks in the same pattern as fireblast, no longer consumes all charges at once.\n_-_ Rebalanced rooting time, AOE size, farming cap, grass and plant spawning frequency, and upgrade scaling.\n_-_ Added a new unique plant that is only summoned when spending 3 charges of regrowth.\n\n_Starflower_ is no longer a special regrowth plant, so it's getting a few changes:\n_-_ Starflower no longer has a 1/5 chance to drop its own seed.\n_-_ Starflower is now 2.5x as rare as other seeds, down from 10x."
      },
      {
        "title": "Wand of Magic Missile",
        "body": "The _Wand of Magic Missile_ has received a new ability that lets it better synergize with other wands!\n\nAfter zapping with an upgraded magic missile wand, the hero becomes 'magically charged' for a few turns. When the hero zaps with another lower-level wand, the charge is consumed and that wand will act as if it is the same level as the wand of magic missile!\n\nMy hope with this change is to make magic missile more worthy of upgrades if the player is going for a sort of 'wandslinger' build, while still maintaining the wands weakness when used solo.\n\nI intend to closely watch how this change plays out, and make adjustments if it ends up messing with the Mage too much. As a start to this, the _Battlemage_ on-hit effect for magic missile has been toned down, to prevent a magic missile staff plus a single low-level wand being stronger than just imbuing that wand."
      }
    ],
    "source": "v0_8_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Item Droprate and Inventory Managment",
        "body": "I'm making several changes primarily targeted at reducing inventory clutter. These shouldn't have a significant impact on game balance, but should reduce the likelihood of the player's inventory being clogged with low-value items.\n\n_-_ Bags now appear inside of themselves, rather than taking up main inventory space.\n_-_ Consumable drops are now slightly rarer, but the game is now much more likely to give a variety of consumables over the course of a run.\n_-_ Equipment drops are now slightly rarer, but are also higher in quality on average. In particular enemy equipment drops can now be above +0.\n_-_ Item drops have been added to DM-200s, Ghouls, and Golems."
      },
      {
        "title": "Boss Changes",
        "body": "I'm making some design and balance changes to bosses based on analytics data and feedback:\n\n_Tengu_'s second phase has been removed due to its overall negative reception. In exchange, the traps in Tengu's first phase are now more maze-like. Tengu now also receives an accuracy penalty when attacking at melee range.\n\n_DM-300_'s boss fight now starts after the player explores its arena, the supercharge sparks now move more quickly, and several dialogue lines have been tweaked. This will hopefully make it easier for the player to understand what to do when DM-300 becomes supercharged.\n\n_Yog-Dzewa_ is receiving some smaller balance tweaks:\n_-_ Yog laser damage down to 20-30 from 20-35\n_-_ Bright/Dark fist ranged damage down to 10-20 from 12-24\n_-_ Burning fist now evaporates slightly more water tiles"
      },
      {
        "title": "Interface Adjustments",
        "body": "Aside from the new hero select, several other interfaces have been adjusted as well:\n_-_ The about scene has been expanded with more credits listings and links.\n_-_ Small improvements to icon style and button layout on the title screen.\n_-_ The layout of the language selection window has been improved.\n_-_ The settings window now uses icons for its tabs, instead of text.\n_-_ Adjusted the layout of buying and selling windows slightly."
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "_-_ The game's startup time has been substantially improved on devices with slower storage.\n_-_ Volume sliders are now more sensetive at the lower range.\n_-_ A keybinding has been added for resting.\n\n_-_ Passive enemies are no longer automatically surprise attacked.\n_-_ Several buff durations have been slightly tweaked to be more consistent.\n_-_ The footwear of nature now only lets you select seeds that you haven't fed to it already.\n\n_-_ Cell checking visual effects have been improved.\n\n_-_ Updated translations."
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed:\n_-_ Various visual/textual errors\n_-_ Various rare crash bugs\n_-_ Levitation applying ground pressing effects before actually ending\n_-_ Ascend/descend working while rooted\n_-_ Scroll of remove curse not being usable while degraded\n_-_ Stone glyph not clamping negative accuracy or evasion\n_-_ Incorrect interactions between corrupting and on-kill effects\n_-_ Unblessed ankh revives waking up mimics\n_-_ Rogue armor's blink not going over terrain in some cases\n_-_ DM-300 being able to drill out of its arena in rare cases\n_-_ Dark & bright fists rarely teleporting to unreachable places\n_-_ Summoning traps failing to summon anything in some cases\n_-_ Debuffs being incorrectly persisted in rankings\n_-_ Tengu cleansing doomed debuff between first and second phase\n_-_ Gasses being examinable when not visible\n_-_ Fireblast applying debuffs to dead enemies\n_-_ Update checker using data on metered networks"
      }
    ],
    "source": "v0_8_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.buffs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Ring of Wealth and Lucky Enchant",
        "body": "The _Ring of Wealth_ has been substantially buffed to make it more worth investing upgrades in:\n_-_ Regular drop chance boost up to 25% from 20%.\n_-_ Special ring of wealth drops now increase in value, not frequency, as the ring levels.\n_-_ Removed guaranteed +0 weapons/armor from special ring of wealth drops.\n_-_ Added new vfx to special ring of wealth drops to better indicate how rare a drop was.\n\nThe _Lucky_ Enchantment is also being buffed:\n_-_ Lucky now gives low and medium value drops from ring of wealth's special reward pool."
      },
      {
        "title": "Assassin and Sniper",
        "body": "The _Assassin_ is having a little trouble now that more enemies have tools to counter raw damage, so he's getting a boost:\n_-_ Preparation now gives a +15% damage bonus at 1/3/6/11 turns, up from a +10% damage bonus at 1/3/6/11/16 turns.\n_-_ Preparation now executes low health enemies, rather than dealing more damage.\n_-_ Preparation can now execute bosses if they are very weak.\n\nThe _Sniper_ is also having trouble after 0.8.0, so she's getting a boost as well:\n_-_ Sniper's mark now lasts 4 turns, up from 2.\n_-_ Sniper shot damage scaling with distance increased, now caps at 3x damage, up from 2.5x."
      },
      {
        "title": "Wand of Warding",
        "body": "The _Wand of Warding_ has received a variety of changes focused around making it more powerful and easier to use:\n_-_ Wards/sentries are now inorganic\n_-_ Ward/sentry energy cost and warding energy capacity reduced by 1\n_-_ Ward/sentry vision range increased by 1\n_-_ Ward/sentry attack speed standardized to 0.5x/1x\n_-_ Greater wards now get 5 zaps, up from 4\n_-_ Lesser sentries now start with 4 less HP for each zap they used as a ward\n_-_ Upgrading a sentry now always grants it the largest possible health boost\n_-_ Sentry healing up to 8/10/15 from 6/8/12\n\n_-_ Ward sprites now visually darken as they use up charges\n_-_ Sentries now show how much they are being healed\n_-_ Wards can now be adjacent to eachother\n_-_ Wards can now be summoned out of FOV if nothing is in the way\n_-_ Wards now spawn adjacent to an enemy/wall if shot at one"
      },
      {
        "title": "Various Item Buffs",
        "body": "I'm buffing items that are performing poorly after v0.8.0:\n\nSeveral wands need a boost as raw damage is now less effective:\n_- Disintegration_ base range up to 6 from 4.\n_- Lightning_ no longer harms allies, self-damage down to 67% from 100%.\n_- Frost_ can now stack chill, and chill damage reduction down to 5% per turn from 10%.\n_- Fireblast_ now spreads fire in a wider cone shape.\n_- Potion of Dragon's Breath_ uses this wider cone too.\n\nWith more ranged enemies, knockback needs more utility:\n_- Knockback effects_ now close doors if the knockback target was inside one.\n\nVarious other items/enchants are also being buffed:\n_- Horn of Plenty_ charge rate increased by 25%\n_- Shocking_ no longer harms allies\n_- Camouflage_ now applies regular invisibility\n_- Flow_ speed multiplier increased to 2 + 0.25xlvl from 2.\n_- Corrupting_ proc rate scaling increased by ~20%"
      }
    ],
    "source": "v0_8_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.nerfs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Various Item Nerfs",
        "body": "I'm nerfing items that are overperforming due to v0.8.0:\n\nThe _Wand of Corruption_ is once again overpowered, so I'm trying out making it more dependant on enemy health:\n_-_ Enemies now have 5x resistance at full HP, up from 3x.\n\nAs _Wand of Frost_ was buffed, I'm scaling back the battlemage's frost ability a bit:\n_-_ Battlemage frost on-hit now only freezes at 10+ turns of chill, rather than at 2-10 turns.\n\nMagic defense items are being scaled back due to the increased number of magical enemies:\n_- Ring of Elements_ resist per level down to 17.5% from 20%\n_- Antimagic_ defense reduced by ~20%\n\nA few other items/enchants are being adjusted as well:\n_- Ethereal chains_ levelling speed reduced\n_- Timekeeper's Hourglass_ sand cost doubled\n_- Chilling_ and _Shocking_ proc rate reduced\n_- Swiftness_ now requires 2 tiles of space, up from 1\n_- Thorns_ proc rate scaling reduced by ~50%"
      },
      {
        "title": "Various Weapon Nerfs",
        "body": "A few weapons are also being toned down:\n\nAs warlocks no longer reduce hero strength, the greataxe is now much easier to use and is too strong as a result:\n_- Greataxe_ base dmg reduced to 5-45 from 5-50\n\nDefense is now much more useful overall, so several defense-granting weapons are performing better than intended:\n_- Greatshield_ base block down to 0-6 from 0-10\n_- Gauntlet_ blocking reduced to 0 from 0-4\n_- Roundshield_ base dmg down to 3-10 from 3-12\n_- Roundshield_ base block down to 0-4 from 0-5\n_- Sai_ blocking reduced to 0 from 0-2"
      }
    ],
    "source": "v0_8_X_Changes"
  },
  {
    "title": "v0.8.0",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v0_8_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released April 16th, 2020\n_-_ 197 days after Shattered v0.7.5\n_-_ 546 days after Shattered v0.7.0\n\nv0.8.0 is easily the largest update Shattered has ever received in terms of game content. It included sweeping changes to basically every enemy after floor 10. This included full reworks to three of the game's bosses, which were some of the most well-received changes I've ever made to Shattered.\n\nThese changes also heavily influenced item and class balance. Offense and defense became more fairly balanced, as many enemies gained mechanics that couldn't be ignored by just dealing more damage to them. I would say this update marks another new era in Shattered's development, as the experience of playing the game changed so substantially.\n\nAt over 6 months v0.8.0 also took longer than any other update and it could have easily been released as 3 smaller updates instead. I felt similarly about v0.7.0, and since then I've tried to structure content releases so that updates don't take longer than about 3 months."
      },
      {
        "title": "Misc Enemies",
        "body": "_DM-100s_ have been added to the prison to replace gnoll shamans. They behave very similarly to prison shamans, but have a few stat tweaks:\n_-_ Health increased to 20 from 18.\n_-_ Removed bonus damage vs enemies in water.\n_-_ The Max level for hero to earn exp from them is reduced to 13 from 14.\n\n_Mimics_ have been reworked! I don't want to fully spoil the surprise, but they are now deadlier but offer more counterplay. Keep an eye on chests before you open them...\n\n_Golden and Crystal Mimics_ have also been added! Golden mimics have higher stats but a better reward, and crystal mimics will try to run away with their loot! Neither require a key to open.\n\n_Armored Statues_ have been added as a rare variant to regular statues. These statues have much higher defense and HP, but will give you both a weapon and armor if you kill them."
      },
      {
        "title": "Caves",
        "body": "Vision range in the caves is now the same as other regions.\n\n_Bats_ have had their damage reduced by 13%, and heal for less when they attack. This should make them less oppressive in the early caves.\n\n_Gnoll Brutes_ now deal ~8% less damage, and rage at 0 hp instead of 1/4 HP. This rage grants them shielding that slowly fades over time. When the shield runs out, they die.\n\n_Gnoll shamans_ have been completely reworked for the caves. They are more powerful and inflict different debuffs depending on the color of their mask.\n\n_Spinners_ are now 20% more evasive, 10% more accurate, and now spit their webs toward the hero from a distance. Their webs block projectiles, but can be cleared.\n\n_DM-200s_ are a new enemy in the later parts of the caves. They are too big to move into tunnels and doors, but make up for it with high stats and a toxic gas attack."
      },
      {
        "title": "DM300",
        "body": "The DM-300 fight has been reworked! DM-300 now has redesigned abilities, a new boss arena, and multiple phases!\n\nAs a part of this rework, DM-300's direct stats have been adjusted:\n_-_ Health increased to 300 from 200\n_-_ Evasion reduced by ~17%\n_-_ Damage reduced by ~11%\n_-_ Accuracy reduced by ~28%"
      },
      {
        "title": "Dwarven City",
        "body": "_Dwarven Ghouls_ are a new enemy which replace elementals as the most simple opponent in the city. They are fairly weak on their own, but always travel in groups.\n\n_Elementals_ now have ~10% less HP, multiple different types, and will occasionally fire debuffing ranged attacks. The debuffs they inflict, and their resistances, vary by the elemental type.\n\n_Monks_ no longer disarm, but instead build focus which allows them to always dodge one physical attack. Monks start combat with full focus and build it faster when on the move.\n\n_Warlocks_ now deal ~21% less damage in melee, but have a nasty new debuff. They inflict 'degraded', which temporarily weakens heavily upgraded gear.\n\n_Golems_ have been entirely reworked and are now large enemies like DM-200s. Unlike DM-200s they have no ranged attacks, but instead use dwarven teleportation magic to compensate for their low mobility."
      },
      {
        "title": "Dwarf King",
        "body": "The Dwarf King fight has received a full rework! His fight still heavily features minion summoning, but now also features new abilities, a new arena, and multiple phases!\n\nAs a part of this fight rework DK's stats have been adjusted:\n_-_ Damage reduced by ~40%\n_-_ Accuracy reduced by ~18%\n_-_ Armor reduced by ~30%\n_-_ Evasion reduced by ~12%"
      },
      {
        "title": "Demon Halls",
        "body": "Floor 21 is now a regular demon halls floor\n\n_Ripper Demons_ are a new basic enemy. They have high damage attacks and a leap ability, but have weaker defensive stats. Instead of spawning normally, they are created by the next enemy...\n\n_Demon Spawners_ exist in special rooms within the demon halls, and create a steady stream of ripper demons as long as they are alive. Spawners do not return once killed, and award a bunch of EXP and a guaranteed potion of healing.\n\nMinor adjustments have been made to existing demon halls enemies:\n_-_ Spawn rates reduced slightly, to account for ripper demons.\n_-_ Succubi now drop scrolls which are more likely to be rare.\n_-_ Evil Eyes now always drop dew, a seed, or a runestone.\n_-_ Scorpios now drop potions which are more likely to be rare. They cannot drop healing.\n_-_ Acidic scorpios now inflict ooze and don't reflect damage."
      },
      {
        "title": "Yog-Dzewa",
        "body": "The Yog-Dzewa fight has been reworked! The key ingredients (eye, fists, and larva) are still present, but the specific stats, mechanics, and pacing of the fight have been almost totally redone.\n\nMost notably, the fight is now much more evenly paced. Rather than summoning the same two fists every time at the start of the fight, Yog now summons fists steadily as the fight progresses. The fists also won't be the same each time, which gives the fight some variance.\n\nTo discourage skipping the demon halls, the fight is also affected by how many demon spawners were left alive on the previous floors. Expect the fight to be much harder if demon spawners are left alive!"
      }
    ],
    "source": "v0_8_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Trap Adjustments",
        "body": "I've re-evaluated several lategame traps, and trap spawning frequency. My hope with these changes is to make traps less oppressive in the lategame, while still keeping their general effect wherever possible.\n\nTraps now show up ~10% more in the sewers, scaling down to ~25% less in the demon halls.\n\n_-_ Worn dart traps now deal more damage\n_-_ Ooze traps now affect a 3x3 area\n_-_ Explosive traps no longer appear as regular random traps, but still show up in special rooms\n_-_ Cursing traps now only curse a single worn weapon or armor\n_-_ Disintegration traps no longer affect items in the player's inventory\n_-_ Disarming traps are now more common, but cannot teleport your weapon too far away\n_-_ Pitfall traps are now more common, affect a 3x3 area, and give you one turn to react\n_-_ Distortion traps are now more common, can appear in the city, and have a reworked effect. They now act as more chaotic summoning traps, instead of resetting the current floor."
      },
      {
        "title": "Weapon and Armor Changes",
        "body": "While I intend to make larger changes in a future update, I've decided to do some targeted improvements to class armors now to make the abilities more usable:\n_-_ Class armor now has a charge percentage which builds at a rate of 50% per level, each ability uses 35% charge.\n_-_ Stun from heroic leap increased to 5 turns from 3.\n_-_ Molten earth now roots for 5 turns, up from 3, and deals a burst of immediate damage.\n_-_ Smoke bomb now stealths the rogue for 10 turns and blinds for 5 turns, up from 2, but only blinds enemies adjacent to the rogue's old location.\n\nWeapon/armor spawns have been adjusted, primarily to remove rare low tier item drops in the lategame:\n_-_ Tier 2 items no longer spawn in caves+\n_-_ Tier 3 items no longer spawn in demon halls\n_-_ Tier 4 items are slightly more common in caves, slightly less common in city\n_-_ Tier 5 items are notably more common in city, slightly more common in demon halls"
      },
      {
        "title": "AI Tweaks",
        "body": "Improvements have been made to hero, ally, and enemy AI:\n\n_-_ Wandering characters are now less likely to repeatedly block eachother in hallways.\n\n_-_ Characters can now approach their enemy even if the path to them is blocked.\n\n_-_ Characters are now more willing to switch targets if the path to their current target is blocked.\n\n_-_ Fleeing enemies are now more willing to run around the hero to retreat.\n\n_-_ The hero is now interrupted if their path becomes obstructed by an ally."
      },
      {
        "title": "libGDX Desktop Functionality",
        "body": "The desktop version of the game is now running through the same codebase as the Android version! Prior updates (back to v0.2.2) have been using a separate desktop-specific codebase.\n\nMoving forward the desktop version of the game will be at feature parity with the Android version, which includes translations, access to betas, and release timings!\n\nCurrently all features from the old desktop codebase have been re-implemented in this version:\n_-_ Keyboard support, including movement and keybindings\n_-_ Mouse support, including scroll to zoom\n_-_ Full window management support, including fullscreen\n_-_ Update notifier (also now appears for android users)\n\nThe following additional features have also been added:\n_-_ Support for all languages, including asian scripts\n_-_ Support for smooth font (droid sans) on all languages\n_-_ A crash popup, which includes debug info"
      },
      {
        "title": "Update Notification",
        "body": "A little blinking button will now appear in the bottom-left of the title screen if an update is available for the game. \n\nThe Google Play version of the game uses Google's in-app updates library, and will seamlessly update the game through Google Play if the user accepts the prompt.\n\nOther versions of the game will grab update info from Github, and will direct the player to the latest releases page to download the update.\n\nNote that on Android, both updaters require Android 5.0+ to work correctly. If your device isn't compatible the notification simply won't appear."
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "_-_ The game now flashes red when the hero is badly hurt.\n\n_-_ Imp now assigns monks or golems based on depth.\n_-_ Number of monks/golems required reduced to 5/4 from 8/6.\n\n_-_ Torch light duration reduced to 250 turns from 300.\n_-_ Each demon halls floor now contains 2 torches, up from 1.\n\n_-_ The velvet pouch now stores goo blobs and metal shards.\n_-_ Items will now go into the main inventory if a bag is full.\n\n_-_ Shops can now stock more exotic weapons.\n_-_ Improved logic for which bag a shop stocks.\n\n_-_ Upgrading a stack of missile weapons now resets the durability of the stack\n_-_ Brewing a potion with 3 of the same seed now identifies it.\n_-_ Skeletal remains now always spawn a wraith if a cursed item spawned within them."
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed:\n_-_ Rare freeze bugs when enemies make ranged attacks\n_-_ Loading screens very rarely freezing\n_-_ Various bugs in the new Tengu fight\n_-_ Unstable spellbook not casting spells if the game was closed while using it\n_-_ Shurikens sometimes not attacking instantly even after the hero moved\n_-_ Items spawning on the same tile as an enemy spawn\n_-_ Unidentified alchemists toolkit being usable in alchemy\n_-_ Storm clouds spreading faster than intended\n_-_ Chests opening when they are teleported\n_-_ Teleportation rarely placing the hero onto hidden traps\n_-_ Viscocity glyph not considering all armor sources when applying deferred damage\n_-_ Wand of warding bolts not pushing on terrain\n_-_ Wand of prismatic light rarely revealing areas it shouldn't\n_-_ Upgraded wands not spawning fully charged"
      }
    ],
    "source": "v0_8_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.buffs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Sniper Shot",
        "body": "Sniper shot is currently performing quite poorly versus the sniper's other abilities, so I'm giving it a significant buff:\n\n_-_ Base sniper shot damage increased by 20%\n_-_ Sniper shot damage scaling with distance increased. At high distance sniper shot will deal up to 40% more total damage."
      },
      {
        "title": "Wand of Corruption",
        "body": "This is actually a bugfix, but is so significant that I'm listing it as a buff for clarity:\n\n_-_ Fixed Wand of corruption acting as if it were one level weaker than it was in some cases.\n\n_-_ Doubled corruption resistance reduction from debuffs, as it was 50% weaker than intended. It is now as strong as listed in 0.7.5 changelog (50% for major debuffs, 25% for minor)\n\nAdditionally, corruption is getting access to two of the new debuffs added in 0.8.0: _Hex,_ and _Weakness._"
      },
      {
        "title": "Bless changes",
        "body": "Accuracy and evasion bonuses from blessed buff increased to 25% from 20%."
      },
      {
        "title": "Stone of Augmentation",
        "body": "The Evasion armor augment has been underperforming verses the defence augment, so I'm adjusting the stat tradeoff they provide:\n_-_ Evasion now grants 33% more evasion\n_-_ Defense now costs 33% more evasion"
      },
      {
        "title": "Necromancers",
        "body": "To better balance overall prison difficulty, I've strengthened necromancers slightly:\n_-_ Necromancer evasion increased by ~18%"
      }
    ],
    "source": "v0_8_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.nerfs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Stone of Augmentation",
        "body": "The Defense armor augment has been overperforming verses the evasion augment, so I'm adjusting the stat tradeoff they provide:\n_-_ Defense now costs 33% more evasion\n_-_ Evasion now grants 33% more evasion"
      },
      {
        "title": "Enemy Nerfs",
        "body": "To better balance overall prison difficulty, I've weakened prison guards slightly:\n_-_ Prison guard accuracy reduced by ~15%\n_-_ Prison guard armor reduced by ~12%\n\nSome unnecessary enemy debuff resistances have been removed:\n_-_ Several enemies are no longer immune to terror or amok\n_-_ Evil eyes and wraiths no longer resist grim\n_-_ Golems and succubi are no longer immune to sleep\n_-_ Bees are no longer immune to poison"
      }
    ],
    "source": "v0_8_X_Changes"
  },
  {
    "title": "v0.7.5",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v0_7_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released October 2nd, 2019\n_-_ 76 days after Shattered v0.7.4\n\nv0.7.5 was a precursor update to v0.8.0, with reworks and expansions to enemies and bosses in the first two regions of the game. I focused on the first two regions for this update as I was already reasonably happy with them after improvements from much earlier updates, and so the changes needed were more minor. I was originally planning to do each future region in its own update, but ended up balling them all up into v0.8.0, which took half a year as a result!\n\nThe only major correction to these changes that I needed to make in the future were to Tengu's boss fight. In the second phase of the fight in v0.7.5 the player had to navigate around traps while Tengu was offscreen. I wanted this to be a bit of a break, but it felt more like it interrupted the fight than anything else. After v0.8.0 it was clear to me that multi-phase bosses did not need break phases, and so I removed the second phase from Tengu."
      },
      {
        "title": "Sewer Enemies",
        "body": "Two new enemies have been added to the sewers!\n\n_- Snakes_ are an evasive enemy which mainly shows up on early floors, they help teach the importance of surprise attacks.\n_- Slimes_ primarily appear on floor 4, and are an enemy type which rewards defense over damage.\n\nGoo's level has also received significant changes. It now uses a new unique level layout pattern, and Goo itself always spawns in a new unique room type.\n\nI have also made slight balance changes to the Goo fight itself. 1x1 pillars have been mostly removed from Goo's arena to reduce surprise-attack spam, but Goo's damage has been reduced by 20% to compensate."
      },
      {
        "title": "Prison Enemies",
        "body": "_Necromancers_ have been added to the prison! These powerful enemies fight by summoning and buffing undead.\n\nThe _Tengu_ boss fight has been totally reworked! The fight still takes place over 3 stages, and has a similar core theme, but I have totally ditched the tedious maze and chasing mechanics from stages 2&3, and have given Tengu several new abilities. Watch your step!\n\nAs a part of this rework, Tengu's stats have also been adjusted:\n_-_ HP up to 160 from 120\n_-_ Evasion reduced by 25%\n_-_ Damage reduced by 30%\n_-_ Accuracy reduced by 10%"
      },
      {
        "title": "libGDX Text Rendering!",
        "body": "The game's text renderer is now using libGDX freetype. This looks almost identical to the existing text but is slightly crisper, platform-independent, and much more efficient!\n\nText rendering was the last bit of android-dependant code, so the game's core code modules (~98% of its code) are now being compiled as general code and not android-specific code!\n\nBecause this system isn't android-dependant, all latin and cyrillic languages are now supported on desktop! Asian script languages coming soon."
      }
    ],
    "source": "v0_7_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Enemy Changes",
        "body": "_-_ Significantly improved the consistency of enemy spawns (large numbers of the same enemy and large enemy groups should be less common)\n\n_-_ Adjusted enemy spawn chances on floors 1-10 to make room for new enemies\n\n_-_ Skeletons no longer rarely appear on floor 4\n\n_-_ Guards no longer drop healing potions, they are now dropped by necromancers\n_-_ Guards now grant 7 exp, up from 6\n\n_-_ Crabs now deal 1-7 damage, down from 1-8\n\n_-_ Albino rats now grant 2 exp, up from 1\n_-_ Albino rats now drop mystery meat"
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "_-_ The game camera now smoothly follows the hero while they are moving, instead of snapping to their location.\n\n_-_ Standardized word use when attacks miss to reduce confusion. Enemies now always 'block' or 'dodge'.\n\n_-_ Various improvements to wording on the supporter menu for Google Play users.\n\n_-_ Various internal code improvements"
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed:\n_-_ Various stability issues caused by the libGDX conversion\n_-_ Bolts from wand of lightning not spreading in many cases where they should\n_-_ Thrown weapons sticking to corrupted characters when they shouldn't\n_-_ Area-based effects behaving oddly in rare cases\n_-_ Thieves not escaping when they should in many cases\n_-_ Sai and gauntlets giving 1 more defense than what their descriptions stated\n_-_ Players rarely being able to open containers/doors from a distance\n_-_ Black texture errors on older android devices\n_-_ Scenes not fading in when they should in certain cases\n_-_ Small amounts of stuttering when the hero moves\n_-_ Various rare crash bugs"
      },
      {
        "title": "{{scenes.changesscene.language}}",
        "body": "Added new Language: Japanese!\n\nUpdated Translations and Translator Credits!"
      }
    ],
    "source": "v0_7_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.buffs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Wand Buffs",
        "body": "Blast wave is an excellent sidearm wand, but not as good when invested in. I'm making the wand a bit stronger and less risky to hopefully make it more worthy of upgrades.\n_-_ Increased AOE damage from 67% to 100%, AOE knockback force is unchanged\n_-_ AOE no longer damages hero/allies, but still knocks them back\n\nCorrosion is a very powerful wand in the right hands, but is currently a bit too hard to use right. I'm lightly buffing it to make its power a bit more accessible.\n_-_ Corrosion gas starting damage increased to 2+lvl from 1+lvl"
      },
      {
        "title": "Ring Buffs",
        "body": "Based on their performance, I'm giving a light buff to ring of energy, and a more significant buff to ring of wealth:\n\n_-_ Ring of energy charge boost increased to 30% per level, from 25%\n\n_-_ Ring of wealth exclusive drops are 20% more common\n_-_ Rare ring of wealth exclusive drops are now 33% more common"
      },
      {
        "title": "Glyph/Enchant Buffs",
        "body": "I'm giving some significant buffs to underperforming rare enchants/glyphs:\n\n_-_ Proc chance for corruption enchant increased by ~25% at all levels\n\n_-_ Proc chance for glyph of affection increased by ~50% at +0, scaling to ~10% at +10"
      }
    ],
    "source": "v0_7_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.nerfs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Wand of Living Earth",
        "body": "I'm adjusting the wand of living earth to make it less able to stand on its own as a run-winning item. It should excel at providing defensive power, but shouldn't also give good offense.\n\n_-_ Guardian average damage decreased by 33%\n_-_ Base wand damage up to 4-6 from 3-6\n_-_ Wand damage scaling down to 0-2 from 1-2"
      },
      {
        "title": "Wand of Corruption",
        "body": "Corruption is performing extremely well when invested in, so I'm buffing its base power but reducing its upgraded power. I'm also putting more emphasis on debuffs helping corruption chances:\n\n_-_ Corruption resistance reduction from minor debuffs up to 25% from 20%\n_-_ Corruption resistance reduction from major debuffs up to 50% from 33%\n_-_ Corruption base power adjusted to 3+lvl/2 from 2+lvl\n\n_-_ Wraith corruption resistance reduced slightly, to put them into line with other uncommon enemies."
      }
    ],
    "source": "v0_7_X_Changes"
  },
  {
    "title": "v0.7.4",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v0_7_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released July 18th, 2019\n_-_ 56 days after Shattered v0.7.3\n\nv0.7.4 was mainly focused around allies, featuring two new ally-focused wands and a bunch of changes to existing ally-granting items. In particular, the changes to ally AI made a huge impact on how usable they were as dedicated partners through the dungeon. Disposable allies (such as mirror images) always worked decently, but prior to v0.7.4 it was usually a liability to invest upgrades into ally-granting items.\n\nThe two wands added in this update were actually originally concepted all the way back in v0.3.0. I ended up shelving them at the time as I wasn't confident that I would be able to implement them well.\n\nv0.7.4 was also the first update to begin laying groundwork for releasing Shattered on other platforms! While it would still take a while after this to actually release there, these technical changes were an important first step."
      },
      {
        "title": "Wand of Warding",
        "body": "This brand new wand spawns autonomous wards which attack enemies. Wards can be upgraded by being zapped again, and eventually form up into sentry turrets.\n\nThe Wand of Warding does very consistent damage, but requires some setup first."
      },
      {
        "title": "Wand of Living Earth",
        "body": "This new wand has a lower damage output, but grants significant defensive power. The rocks the wand shoots at enemies reform around the hero and absorb damage. If enough rock is built, it will form up into a rock guardian which fights with the player.\n\nThe Wand of Living Earth is lacking in offensive output, but does a great job of pulling focus and damage away from the player."
      },
      {
        "title": "libGDX",
        "body": "Large sections of Shattered's codebase is now using the multiplatform game library _libGDX._ Making the game's codebase less heavily tied to Android is a big step towards making the game available on other platforms!\n\nKeyboard input handling and text rendering are still coupled to Android however. My plan is to back-port those desktop features to the Android codebase, and use that as a universal codebase moving forward.\n\nThis will likely happen slowly over the next few updates, but when its done the desktop version will permanently be at feature parity with the android version!"
      }
    ],
    "source": "v0_7_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Ally AI improvements",
        "body": "Allies which follow the player are now considered to be 'intelligent', and have the following improved behaviours:\n_-_ Intelligent allies will not attack enemies which are asleep, or which haven't noticed the player yet.\n_-_ Intelligent allies will follow the hero through stairs so long as they are near to them.\n\nLastly, the hero can now swap places with any ally, even unintelligent ones."
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "_-_ Overhauled main menu interface to allow for more expandability.\n_-_ Updated hero icons in rankings and saved game screens.\n\n_-_ Class armor abilities no longer affect allies\n_-_ Autotargeting now no longer targets ally characters, in any circumstances.\n_-_ Most scrolls with an area of affect now no longer affect allies. More destructive ones will still damage them though.\n_-_ Added a little surprise if you reach the surface with an upgraded ally item.\n\n_-_ Ring of elements and antimagic effects now apply to damage from wands.\n\n_-_ The great crab can now only block one enemy at a time.\n\n_-_ Shattered Pixel Dungeon now requires Android 2.3+ to run, up from Android 2.2+.\n_-_ Google Play Games and sharing gameplay data now requires android 4.1+, up from 4.0+."
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed:\n_-_ Talisman of foresight warn effect not being saved/loaded\n_-_ Level visuals (e.g. prison torches) rarely bugging out\n_-_ Minor visual errors with ranged enemy attacks.\n_-_ Heavy boomerangs being lost when inventory is full\n_-_ NPCs rarely getting hit by ranged attacks\n_-_ Enemies rarely spawning on top of each other on boss levels\n_-_ Elixir of aquatic rejuvenation being able to heal slightly over max hp\n_-_ Prismatic images not being affected by brimstone and antimagic glyphs\n_-_ Shattered pots being lost if the player has a full inventory\n_-_ Doors incorrectly closing when swapping places with an ally\n_-_ Various rare bugs with heavy boomerangs\n_-_ Various minor text errors"
      },
      {
        "title": "{{scenes.changesscene.language}}",
        "body": "Updated Translations"
      }
    ],
    "source": "v0_7_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.buffs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Dried Rose",
        "body": "The Dried Rose's ghost hero has received some buffs and adjustments to go along with other ally improvements:\n\n_-_ The ghost hero can now be given instructions by using the rose after summoning them, and tapping on a location.\n\n_-_ Ghost HP scaling increased to 8 per petal, from 4.\n_-_ Ghost evasion reduced to 1x hero evasion from 2x.\n_-_ Ghost now heals over time while they are summoned."
      },
      {
        "title": "Enhanced Bomb Buffs",
        "body": "Many enchant bombs are performing poorly compared to some of the more popular ones, such as holy bombs and boss bombs. While I am toning down the strongest bombs a bit, I'm also making some pretty significant buffs to weaker bombs:\n\n_-_ Frost bomb cost down to 2 from 3, now instantly freezes enemies caught in the blast in addition to chilling.\n_-_ Woolly bomb cost down to 2 from 3, now does regular bomb damage in addition to spawning sheep.\n_-_ Noisemaker now explodes when an enemy is attracted to its location.\n_-_ Flashbang cost increased to 6 from 5, now deals regular bomb damage and debuffs in a smaller AOE.\n_-_ Shock bomb cost increased to 6 from 5, now stuns/damages immediately instead of over time with electricity.\n_-_ Regrowth bomb cost increased to 8 from 6, now heals significantly more and spawns more plants."
      },
      {
        "title": "Enchant/Glyph Buffs",
        "body": "Continuing from the changes in 0.7.3, I'm still watching enchantment balance and making buffs where there's room to do so:\n\n_-_ Blazing Enchantment bonus damage increased to 2/3 of burning damage, from 1-3.\n_-_ Shocking Enchantment damage increased to 40% from 33%.\n_-_ Blooming Enchantment chance for a second tile of grass increased to 10% per level, from 5%.\n_-_ Lucky Enchantment proc chance scaling with levels increased by ~2x.\n_-_ Corrupting Enchantment base proc chance increased to 15% from 10%, scaling reduced to compensate.\n\n_-_ Glyph of Flow now grants a flat 2x speed boost in water, up from 1.5x + 0.1x per level."
      },
      {
        "title": "Misc Item Buffs",
        "body": "_-_ Wild energy now gives 4 turns of charging instantly, and 8 turns over time. Up from 10 turns over time.\n\n_-_ Stone of Clairvoyance radius increased to 12 from 8. This increases the area by ~2.25x.\n\n_-_ Allies are now healed by magical sleep, just like the hero."
      }
    ],
    "source": "v0_7_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.nerfs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Subclass Adjustments",
        "body": "The Warlock is intended to require a source of physical damage in addition to a wand to be successful. Upgradeable ally wands are problematic for warlock as you can get magical power and physical damage in one item, which makes his abilities absurdly useful with them. The warlock should synergize with allies, but I have scaled the amount down to more reasonable levels:\n\n_-_ Soul mark healing increased to 40% of damage from 33%\n_-_ Soul mark is now 2/5 as effective when the damage-dealer isn't the hero.\n\nI'm also making a few smaller adjustments to other subclasses which are overperforming:\n\n_-_ Berserker rate of rage loss over time increased by 33% (it is now 2/3 of what it was pre-0.7.3).\n\n_-_ Freerunner bonus evasion reduced by 20%."
      },
      {
        "title": "Glyph Nerfs",
        "body": "_-_ Glyph of Thorns bleed amount reduced to 4+lvl from 4+2*lvl, proc rate increased.\n\n_-_ Glyph of Antimagic base damage reduction reduced to 0-4 from 2-4.\n\n_-_ Glyph of Brimstone shield generation removed. The glyph now only protects the user from fire and does not also grant shielding when the user is aflame."
      },
      {
        "title": "Enhanced Bomb Nerfs",
        "body": "_-_ Holy Bomb no longer blinds characters caught in the blast, recipe cost up to 8 from 6.\n\n_-_ Arcane Bomb damage now falls off based on distance. Reduced to 100%/83%/67% from all 100%.\n\n_-_ Shrapnel Bomb damage now slightly falls off based on distance. Damage is reduced by 5% per tile of distance."
      }
    ],
    "source": "v0_7_X_Changes"
  },
  {
    "title": "v0.7.3",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v0_7_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released May 23rd, 2019\n_-_ 66 days after Shattered v0.7.2\n\nv0.7.3 was another variety update, focused on several incremental additions, improvements, buffs, and nerfs. This update came out relatively quickly as I wanted to respond to feedback from the enchantment changes in v0.7.2. Several of the new enchantments added in v0.7.2 were adjusted or replaced entirely, as I came up with better ideas for enchantments that weren't just damage boosts.\n\nThere were also significant additions and improvements to alchemy and thrown weapons. Just like with enchantments, I was still working on finding the best balancing for many alchemy recipes. v0.7.3 helped, but more changes were needed to the system itself in future updates. One notable change was allowing players to create tipped darts anywhere, instead of having it by part of the alchemy system. This led to a huge increase to the usage of tipped darts."
      },
      {
        "title": "Enchantment Changes",
        "body": "Several changes have been made to enchantments, based on feedback from 0.7.2:\n\n_-_ Precise and swift enchantments have been removed.\n\n_-_ Lucky and blooming are now uncommon enchants, instead of rare and common.\n\n_-_ Kinetic is a new common enchantment! This enchantment preserves excess damage when an enemy is killed and applies it to your next hit.\n\n_-_ Corrupting is a new rare enchantment! When killing an enemy, there is a chance you will corrupt it instead."
      },
      {
        "title": "New Thrown Weapons",
        "body": "Four new thrown weapons have been added!\n\n_-_ Throwing clubs are a tier-2 weapon with extra durability\n\n_-_ Kunai are a tier-3 weapon with bonus damage on sneak attacks\n\n_-_ Heavy boomerangs are a tier-4 weapon which returns after being thrown\n\n_-_ Force cubes are a tier-5 weapon which damage enemies in a 3x3 area"
      },
      {
        "title": "New Boss Recipes",
        "body": "Two new recipes have been added, one which uses goo blobs and another which uses metal shards.\n\n_-_ Elixir of arcane armor requires a goo blob and a potion of earthen armor. It grants a long-lasting resistance to magic.\n\n_-_ Wild energy requires a metal shard and a scroll of mystical energy. It grants large amounts of recharging, but with some unpredictable effects attached!"
      }
    ],
    "source": "v0_7_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Darts",
        "body": "Dart tipping has been removed from the alchemy system. Darts can instead be tipped right from the inventory.\n\nTipped darts have had their shop price reduced by 33%, and can now be cleaned if you don't wish to use the effect.\n\nThe alchemy guide has been adjusted due to the removal of dart tipping from alchemy. It now has 9 pages (down from 10), and the order of pages have been adjusted to put some simpler recipes earlier."
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "_-_ Shattered honeypots are now stackable, and can be sold for a small amount of gold.\n\n_-_ The changes list has been split into three separate groups, so that the game's entire change history isn't loaded all at once.\n\n_-_ Tengu now throws his shurikens one at a time, just like other ranged enemies. The speed of the shurikens has been increased to compensate, so that the player doesn't need to keep waiting while Tengu's attacks are in flight.\n\n_-_ After the tengu boss battle, any extra items now drop in tengu's cell, instead of a random prison cell.\n\n_-_ The hero will no longer step onto visible traps if that trap wasn't discovered when movement started.\n\n_-_ When the mage's staff is cursed, the wand within the staff will now also be cursed.\n\n_-_ Scrolls of transmutation can now be used on thrown weapons.\n\n_-_ Improved the coloration of crystal keys. They should now be more distinct from iron keys."
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed:\n_-_ Prismatic images causing errors when falling into pits\n_-_ Secret rooms never spawning in the earlier parts of a region\n_-_ Curse of multiplicity not working correctly on boss floors\n_-_ Curse of multiplicity closing doors when it shouldn't\n_-_ Ring of wealth rarely generating items which are blocked by challenges\n_-_ Windows rarely appearing in places they shouldn't\n_-_ Odd behaviour when the player is killed by electricity or a grim weapon\n_-_ Explosions destroying armor with the warrior's seal on it\n_-_ Various minor visual bugs\n_-_ Various rare crash bugs"
      },
      {
        "title": "{{scenes.changesscene.language}}",
        "body": "Updated Translations"
      }
    ],
    "source": "v0_7_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.buffs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Berserker & Gladiator",
        "body": "Because of nerfs I have made to the scaling of the warrior's shield regen, I have some power budget to give to his subclasses!\n\nBerserker rate of rage loss decreased by 50%. It should now be easier to hold onto rage at higher health, but being injured will still help to retain it longer.\n\nGladiator is now significantly more flexible:\n_-_ Using items no longer resets combo\n_-_ Throwing weapons now increment combo\n_-_ Slam ability now deals damage based on armor, instead of simply increasing damage."
      },
      {
        "title": "Boss Recipe Buffs",
        "body": "All recipes made with ingredients dropped by bosses have been buffed (except bombs):\n\n_-_ Caustic brew now affects a 7x7 area, up from 5x5. Energy cost of caustic brew reduced to 4 from 8.\n\n_-_ Elixir of aquatic rejuvenation now heals faster, and does not waste healing if the hero is not in water. Total amount of healing reduced to compensate.\n\n_-_ Curse Infusion now grants a single upgrade to wands/weapons/armor in addition to cursing. This upgrade is lost if the item is uncursed.\n\n_-_ Reclaim trap no longer grants recharging, now stores the trap instead. The trap can then be triggered anywhere the player likes."
      },
      {
        "title": "Other Item Buffs",
        "body": "_-_ Ring of elements now grants 20% resistance per level, up from 16%. However, ring of elements also no longer applies to melee attacks from magic-wielding enemies.\n\n_-_ Throwing stone base damage increased to 2-5 from 1-5\n_-_ Throwing stone durability increased to 5 from 3\n\n_-_ Throwing hammer base damage increased to 10-20 from 8-20"
      },
      {
        "title": "Enchant/Glyph Buffs",
        "body": "_-_ Vampiric now has a chance to heal for large amounts, instead of always healing for small amounts.\n\n_-_ Entanglement no longer roots, now only applies herbal armor buff. Amount of herbal armor granted reduced to compensate.\n\n_-_ Affection charm duration up to 8-12 from 4-12. This means an affection proc now guarantees a free hit.\n\n_-_ Potential no longer grants small amounts of partial charge on every hit, now has a chance to grant one full charge instead. Overall amount of charge given increased by ~20%."
      }
    ],
    "source": "v0_7_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.nerfs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Tomahawk",
        "body": "The Tomahawk has been adjusted to make its damage more upfront, but also to reduce its extreme damage scaling with upgrades.\n\n_-_ Tomahawk damage scaling increased to 2-4 per level, up from 2-2\n_-_ Tomahawk bleed damage now starts at 60% of damage, down from 100%"
      },
      {
        "title": "Warrior Nerfs",
        "body": "Warrior shielding regeneration scaling reduced. It is now a flat 1 shield every 30 turns. This is a very slight buff to the earlygame, and a significant nerf to the lategame.\n\nI made this change as too much of the warrior's power was put into his base class, and into a passive ability that players tend to ignore. By removing this power, I can put more power into the warrior's subclasses, which should make the warrior feel more fun and interesting without significantly nerfing him overall."
      },
      {
        "title": "Trap Adjustments!",
        "body": "Several traps have been slightly adjusted due to reclaim trap's new functionality:\n\n_-_ Disintegration trap no longer deals damage based on target HP\n_-_ Flock trap duration no longer scales with depth\n_-_ Bosses now resist grim traps, Yog is immune\n_-_ Pitfall traps do not work on boss floors\n_-_ Reduced poison dart trap damage scaling\n_-_ Rockfall traps trigger in a 5x5 AOE when cast from reclaim trap\n_-_ Bosses will resist weakening traps"
      },
      {
        "title": "Enchant/Glyph Nerfs",
        "body": "_-_ Chilling now only stacks the chilled debuff up to 6 turns.\n\n_-_ Thorns now bleeds enemies for a set amount based on armor level, instead of scaling with damage dealt.\n\n_-_ Antimagic no longer affects the melee attacks of magic wielding enemies.\n_-_ Antimagic no longer bases its blocking power on armor directly, now uses its own calculation which scales on level. This is a slight boost for lower tier armors and a nerf for higher tier ones."
      }
    ],
    "source": "v0_7_X_Changes"
  },
  {
    "title": "v0.7.2",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v0_7_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released Mar 18th, 2019\n_-_ 90 days after Shattered v0.7.1\n\nv0.7.2 focused on a variety of smaller changes, but the most significant adjustments were to alchemy. Prior to this update a lot of the higher end alchemy recipes required very specific ingredients, so I introduced catalysts to make these recipes more flexible. While more work was still needed, this went a long way toward streamlining the most complex part of the alchemy system.\n\nThis update also made some substantial design changes to enchantments. Since enchantments were more accessible after v0.7.0, I wanted to adjust them to be more about gameplay variety and less about raw damage. Prior to this update several of the most common enchantments were essentially direct increases to damage. Changing this was a good overall direction, but some of the specific changes in v0.7.2 missed the mark, and so I had to revisit enchantment mechanics shortly after."
      },
      {
        "title": "Catalysts!",
        "body": "Added two new recipes: _Alchemical Catalysts_ and _Arcane Catalysts._\n\nThese catalysts are made with any potion/scroll, and a seed/runestone. They replace many specific items for higher-cost recipes. Alchemy should be much more flexible now!\n\nAdditional Alchemy Changes:\n\nWhen a recipe asks for any item of a certain type that item no longer has to be identified.\n\nAlchemy guidebook pages now spawn more slowly at earlier stages of the game, and significantly faster at later stages of the game."
      },
      {
        "title": "Enchantment Overhaul!",
        "body": "Enchantments have been significantly rebalanced to be less about direct damage and more about utility and situational power. Their design should now be more similar to glyphs.\n\nBuffed Enchants: Chilling, Lucky.\n\nNerfed Enchants: Blazing, Shocking, Grim, Vampiric\n\nRemoved Enchants: Vorpal, Venomous, Dazzling, Eldritch, and Stunning.\n\nNew Enchants: Blocking, Blooming, Elastic (formerly a curse), Precise, and Swift.\n\nNew Curse: Polarized.\n\nSome battlemage effects have been adjusted to accommodate these new enchantments. Most of these are very minor, except staff of regrowth, which now procs blooming."
      },
      {
        "title": "Enchantment Adjustments",
        "body": "_-_ Significantly adjusted when enchants/glyphs are lost when items are upgraded. Items are now always safe up to +4, then have a growing chance until +8 where enchantment loss is guaranteed.\n\n_-_ Upgrades now have a set 33% chance to cleanse curses, instead of a chance which scales with level.\n\nMagical Infusion spell adjusted:\n_-_ Recipe changed to: upgrade + catalyst + 4 energy.\n_-_ No longer applies an enchant/glyph, instead is guaranteed to preserve one while upgrading."
      }
    ],
    "source": "v0_7_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Combination Items",
        "body": "The following combination items are no longer craftable, and are effectively removed from the game:\n_-_ Wicked Brew\n_-_ Frigid Brew\n_-_ FrostFire Brew\n_-_ Elixir of Restoration\n_-_ Elixir of Vitality\n\nThese items offered no unique gameplay and existed purely to give a few cheap recipes. Thanks to catalysts filling that role, they no longer have a reason to exist. FrostFire Brew in particular may return in some form."
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "_-_ The Identification system has been adjusted to require EXP gain in addition to item uses. This change prevents exploits where an item could be used in unintended ways to rapidly ID it. Items should ID at about the same rate if exp is gained while using them.\n\n_-_ Increased the max level to gain exp from gnoll brutes and cave spinners by 1.\n\n_-_ Sniper's mark now lasts for 2 turns, up from 1. This should make it easier to use with slow weapons, or while slowed.\n\nElixir of Might reworked:\n_-_ Recipe changed to: strength + catalyst + 5 energy\n_-_ Health boost now scales up with level, but fades after the hero gains a few levels\n\n_-_ Meat Pie recipe cost reduced from 9 to 6, total healing reduced from 45 to 25\n\n_-_ Added a privacy policy link to the Google Play edition of Shattered."
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed:\n_-_ Various rare crash bugs\n_-_ Various minor visual bugs\n_-_ Grim enchant activating when an enemy is already dead\n_-_ Burning destroying scrolls when the hero is immune to it\n_-_ Chasms killing enemies which are already dead in some cases\n_-_ Thieves not correctly interacting with quickslotted items\n_-_ Screen orientation not always being set when game starts\n_-_ Flying characters pushing the ground after teleporting\n_-_ Bombs rarely damaging tengu multiple times\n_-_ Thrown weapons instantly breaking in rare cases\n_-_ Dwarf King summoning skeletons while frozen\n_-_ Incorrect behaviour when wands recharge very quickly\n_-_ Thieves rarely escaping when they are close\n_-_ Beacon of returning losing set location when scroll holder is picked up\n_-_ Recycle not giving an item if inventory is full\n_-_ Rare cases where the game wouldn't save during alchemy"
      },
      {
        "title": "{{scenes.changesscene.language}}",
        "body": "Updated Translations\n\nUpdated Translator Credits"
      }
    ],
    "source": "v0_7_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.buffs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Wand of Transfusion",
        "body": "Wand of Transfusion changed significantly when used on enemies:\n_-_ No longer self-harms, now grants a mild self-shield instead\n_-_ Charm duration no longer scales with level, damage to undead enemies reduced"
      },
      {
        "title": "Ring of Waalth",
        "body": "Ring of Wealth significantly buffed:\n_-_ Special item drops now happen ~50% more often\n_-_ The ring of wealth now awards a greater variety of items from special drops\n_-_ special wealth drops have a 1/10 chance to award a high value item\n_-_ Wraiths and minion enemies no longer have a chance to generate wealth items"
      },
      {
        "title": "Buffed Enchants",
        "body": "_-_ Chilling now stacks with itself over multiple procs\n\n_-_ Lucky buffed/reworked. No longer affects damage, now generates bonus items when enemies are killed with a lucky weapon."
      },
      {
        "title": "Item Balance Adjustments",
        "body": "Several seeds and stones have been buffed:\n_-_ Player can now move without cancelling swiftthistle's effect\n_-_ Duration of poison from sorrowmoss increased by ~33%\n_-_ Increased the strength of warden's earthroot effect\n_-_ Stone of clairvoyance no longer disarms traps, now goes through walls instead\n_-_ Stone of detect curse is reworked, now stone of disarming. Disarms up to 9 traps where it is thrown.\n_-_ Stone of aggression now forces enemies to attack a target. Duration is longer if thrown at allies.\n\n_-_ Scroll of teleportation now teleports the player to the entrance of secret/special rooms instead of into them\n\n_-_ Blessed ankhs now cure the same debuffs as a potions of healing\n\nFire and toxic gas have been adjusted to deal damage based on dungeon depth, and not target max health. This means more damage versus regular enemies, and less versus bosses. Several bosses have lost their resistances to these effects as a result of this change."
      }
    ],
    "source": "v0_7_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.nerfs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Nerfed Enchants",
        "body": "_-_ Blazing no longer deals direct damage, now instead is more likely to set enemies on fire.\n\n_-_ Shocking no longer deals damage to enemy being attacked, deals more damage to surrounding enemies.\n\n_-_ Vampiric now grants less health when hero is at higher HP.\n\n_-_ Grim is now more likely to 'finish off' an enemy, but is less likely to activate at higher enemy health."
      }
    ],
    "source": "v0_7_X_Changes"
  },
  {
    "title": "v0.7.1",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v0_7_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released Dec 18th, 2018\n_-_ 61 days after Shattered v0.7.0\n\nv0.7.1 featured the last of Shattered's hero reworks, this time to the Huntress! I wanted to keep her theme of ranged combat, but expand on how her range could interact with the environment. This led to her being able to 'furrow' grass, which creates all sorts of interesting gameplay. Her primary ranged weapon was also changed to no longer be upgradeable, which was important to make her power more consistent, and her item builds more variable from run to run.\n\nI also finally made throwing weapons proper equipment in v0.7.1 by letting the player upgrade them! Upgraded thrown weapons are pretty niche, but its great to let the player invest in these items just like other pieces of equipment."
      },
      {
        "title": "Huntress Reworked!",
        "body": "The Huntress has received a class overhaul!\n\nHer boomerang has been replaced with a bow. The bow has infinite uses, like the boomerang, but cannot be upgraded directly, instead it will grow stronger as the huntress levels up.\n\nHer knuckledusters have been replaced with studded gloves. This change is purely cosmetic.\n\nThose with runs in progress will have their boomerang turn into a bow, and will regain most of the scrolls of upgrade spent on the boomerang.\n\nThe huntress can now also move through grass without trampling it (she 'furrows' it instead)."
      },
      {
        "title": "Huntress Subclasses Reworked!",
        "body": "Huntress subclasses have also received overhauls:\n\nThe Sniper can now see 50% further, penetrates armor with ranged attacks, and can perform a special attack with her bow.\n\nThe Warden can now see through grass and gains a variety of bonuses to plant interaction."
      },
      {
        "title": "Thrown Weapon Improvements",
        "body": "Thrown weapons now show their tier, ranging from 1-5 like with melee weapons.\n\nAll Heroes now benefit from excess strength on thrown weapons.\n\nThrown weapons now get +50% accuracy when used at range.\n\nThrown weapons can now be upgraded!\n_-_ Upgrades work on a single thrown weapon\n_-_ Increases damage based on tier\n_-_ Gives 3x durability each upgrade\n_-_ Weapons with 100+ uses now last forever\n_-_ Darts are not upgradeable, but tipped darts can get extra durability\n\nRing of sharpshooting has been slightly adjusted to tie into this new upgrade system."
      }
    ],
    "source": "v0_7_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Hero Class changes",
        "body": "All heroes except the warrior now need to be unlocked via new badges. The requirements are quite simple, with the goal of giving new players some early goals. Players who have already unlocked characters will not need to re-unlock them.\n\nTo help accelerate item identification for alchemy, all heroes now start with 3 identified items: The scroll of identify, a potion, and another scroll."
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "Added a partial turn indicator to the game interface, which occupies the same spot as the busy icon. This should make it much easier to plan actions that take more or less than 1 turn.\n\nRings now have better descriptions for their stats! All rings now show exactly how they affect you in a similar way to how other equipment gives direct stats.\n\nPrecise descriptions have been added for weapons which block damage.\n\nAdded item stats to the item catalog.\n\nDropping an item now takes 1 turn, up from 0.5 turns."
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed:\n_-_ various crash bugs\n_-_ various minor visual bugs\n_-_ recycle being able to produce health potions with pharmacophobia enabled\n_-_ magical porter soft-locking the game in rare cases\n_-_ mystical energy recharging some artifacts incorrectly\n_-_ health potion limits not applying to prison guards\n_-_ traps with ground-based effects affecting flying characters\n_-_ odd behaviour when transmuting certain items\n_-_ keys rarely spawning without chests\n_-_ fireblast rarely damaging things it shouldn't\n_-_ dew drops from dew catchers landing on stairs\n_-_ ankh revive window rarely closing when it shouldn't\n_-_ flock and summoning traps creating harsh sound effects\n_-_ thrown weapons being lost when used on sheep\n_-_ various specific errors when actions took more than 1 turn\n_-_ various freeze bugs caused by Tengu"
      },
      {
        "title": "{{scenes.changesscene.language}}",
        "body": "Updated translations\n\nUpdated translator credits"
      }
    ],
    "source": "v0_7_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.buffs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Hero Buffs",
        "body": "_-_ Rogue's cloak of shadows base charge speed increased by ~11%, scaling reduced to compensate.\n\n_-_ Warlock's soul mark base chance increased to 15% from 10%, scaling reduced to compensate.\n\n_-_ Warlock's soul mark hunger restoration increased by 100%, health restoration increased by 33%."
      },
      {
        "title": "Various Item Buffs",
        "body": "_-_ Ring of energy simplified/buffed. Now grants a flat +25% charge speed per level, instead of +1 effective missing charge per level\n\n_-_ Ring of elements power increased to 16% from 12.5%\n\n_-_ Ring of wealth 'luck' bonus increased to 20% from 15%\n\n_-_ Bolas base damage increased to 6-9 from 4-6\n\n_-_ Wand of regrowth now spawns furrowed grass when it begins to run out of energy due to excessive use, instead of short grass.\n\nWand of fireblast buffed:\n_-_ shot distance at 3 charges reduced by 1\n_-_ damage at 1 charge reduced slightly\n_-_ damage at 2/3 charges increased by ~15%"
      },
      {
        "title": "Other Buffs",
        "body": "_-_ vorpal enchant bleed reduced by 20%\n\n_-_ glyph of potential wand charge bonus increased by 20%\n\n_-_ glyph of stone evasion conversion efficiency increased to 75% from 60%"
      },
      {
        "title": "Dwarf King",
        "body": "While I would like to make more extensive changes to Dwarf King in the future, I've made a couple smaller tweaks for now to make him harder to cheese:\n\n_-_ Dwarf King is now able to summon skeletons even if he cannot see the hero\n_-_ Dwarf King is now resistant to fire and toxic gas"
      }
    ],
    "source": "v0_7_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.nerfs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Warrior Nerfs",
        "body": "_-_ Warrior's shielding regen scaling reduced by ~15%. This is primarily a lategame nerf."
      },
      {
        "title": "Ring Nerfs",
        "body": "Ring of furor has been nerfed/simplified:\n_-_ Now provides a flat +10.5% attack speed per level, instead of speed which scales based on how slow the weapon is.\n\nThis means the ring is effectively nerfed for slow weapons and regular weapons, and slightly buffed for fast weapons. A +6 ring grants almost exactly doubled attack speed.\n\n\nThe ring of force's equipped weapon bonus was always meant as a small boost so it wasn't useless if the player already had a better weapon. It wasn't intended to be used to both replace melee and then boost thrown weapons.\n_-_ The ring of force no longer gives bonus damage to thrown weapons."
      },
      {
        "title": "Stone Gauntlet",
        "body": "As furor now works much better with fast weapons, I've taken the opportunity to very slightly nerf sai and gauntlets\n\n_-_ Sai blocking down to 0-2 from 0-3\n_-_ Gauntlet blocking down to 0-4 from 0-5"
      },
      {
        "title": "Shuriken",
        "body": "Shuriken have been adjusted due to the new upgrade system:\n\n_-_ Base damage increased to 4-8 from 4-6\n_-_ Durability reduced to 5 from 10"
      }
    ],
    "source": "v0_7_X_Changes"
  },
  {
    "title": "v0.7.0",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v0_7_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released Oct 18th, 2018\n_-_ 168 days after Shattered v0.6.5\n_-_ 501 days after Shattered v0.6.0\n\nv0.7.0 was Shattered's second longest-developed update at almost 6 months! This update took so long because it included my first attempt at an entirely new gameplay system: item crafting via alchemy!\n\nCrafting was actually something I wanted to do for years but I kept ending up scrapping my plans because they were too complex. Finally I settled on a system that was aimed at giving consumable items new uses, and that didn't interact with equipment at all. Despite my best efforts the system still ended up not quite doing its job while also being too complex. I've ended up steadily improving the system over future updates.\n\nAlso, before v0.7.0 there were a few unique artifacts which only dropped from particular enemies. I standardized these items in v0.7.0 to either be universal, or scrapped them entirely and put some of their functionality into other game systems."
      },
      {
        "title": "Alchemy Overhaul!",
        "body": "The game's alchemy system has been entirely overhauled!\n\nAlchemy is now a full consumable crafting system which lets you create all kinds of new items.\n\nThere is also a new resource: alchemical energy. Every alchemy pot has some energy within it. Some recipes require this energy, so make sure to use it wisely!\n\nAll of this is explained in a new guidebook specifically for alchemy. Pages of it can be found in alchemy rooms. Existing players will be given some pages automatically to get started."
      },
      {
        "title": "Alchemist's Toolkit",
        "body": "The Alchemist's Toolkit returns!\n\nThe toolkit can be found like any other artifact, and acts as a sort of horn of plenty for the new alchemical energy resource."
      },
      {
        "title": "New Consumables",
        "body": "Added a new scroll, potion, and plant!\n\n_-_ Scroll of transmutation is a rare scroll which allows the user to change an item into another one of the same type. Note that it cannot be used to make scrolls of magical infusion.\n\n_-_ Potion of haste is an uncommon potion which grants a temporary burst of speed.\n\n_-_ Swiftthistle is the plant counterpart to potions of haste. Both the plant and tipped dart give various speed or time-based buffs."
      },
      {
        "title": "Runestones",
        "body": "Added 10 new runestones, and runestone crafting!\n\nTwo or three runestones can be crafted by using a scroll with an alchemy pot.\n\nRunestones give various effects that are similar in theme to their scroll counterpart.\n\nRunestones also naturally appear in alchemy rooms, and a new special room type."
      },
      {
        "title": "Exotic Potions",
        "body": "Added 12 new potions which can be created through alchemy!\n\nMix a potion and any two seeds to create an exotic potion with unique effects.\n\nExotic Potions are only available through alchemy, or by transmuting a regular potion."
      },
      {
        "title": "Exotic Scrolls",
        "body": "Added 12 new scrolls which can be created through alchemy!\n\nMix a scroll and any two runestones to create an exotic scroll with unique effects.\n\nExotic Scrolls are only available through alchemy, or by transmuting a regular scroll."
      },
      {
        "title": "New Recipes!",
        "body": "Added ~40 other items which can be created through alchemy!\n\nMost of these recipes require alchemical energy, and information about them can be found within alchemy guidebook pages in the prison and deeper in the dungeon.\n\nAll of these items are only available through alchemy."
      }
    ],
    "source": "v0_7_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Spawn Rate Changes",
        "body": "_-_ Master Thieves' Armband is now a regularly dropping artifact.\n_-_ Thieves now rarely drop a random ring or artifact instead of the armband.\n\n_-_ Blandfruit seeds and wells of transmutation have been removed.\n_-_ Potion of Might and Scroll of Magical infusion are now produced through alchemy.\n_-_ Transmuting potions/scrolls now gives their exotic variant, and vice-versa.\n\n_-_ One runestone of enchantment and one runestone of intution are guaranteed per run.\n_-_ Potion and scroll drops are now slightly more varied.\n_-_ Reduced the droprate of bombs.\n\n_-_ Adjusted enchant/glyph probabilities slightly. rare ones should be slightly more common.\n\n_-_ There is now a guaranteed alchemy room every chapter."
      },
      {
        "title": "Boss reward changes",
        "body": "Boss rewards have been significantly adjusted:\n\n_-_ Lloyd's beacon and Cape of Thorns no longer drop, they are effectively removed from the game.\n\n_-_ Goo and DM-300 now drop unique alchemy ingredients instead.\n\n_-_ Lloyd's beacon has been replaced by alchemy recipes, Cape of Thorns will likely return in some form in the future."
      },
      {
        "title": "Blandfruit",
        "body": "Blandfruit has been changed to be more consistent with potions.\n\nAll blandfruit types now exactly mimic their potion counterparts, there are now no blandfruit-exclusive effects.\n\nWhen a thrown blandfruit shatters, it will now leave behind blandfruit chunks, which can be eaten. This allows offensive blandfruits to be used without losing their food value.\n\nThe previous unique mechanics of earthfruit, sorrowfruit, and firefruit have been recycled into the new alchemy system."
      },
      {
        "title": "Unstable Spellbook",
        "body": "The unstable spellbook has received a mini-rework to go along with the new exotic scrolls.\n\n_-_ Previous enhanced scroll mechanic removed.\n\n_-_ Feeding a scroll to the spellbook now allows you to use either that scroll, or its exotic equivalent.\n\n_-_ Using the exotic variant of a scroll costs 2 charges instead of 1.\n\n_-_ Charge speed at low levels increased. Max charges increased to 8 from 6."
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "_-_ Potions which should be thrown can now be thrown from the quickslot, if they are IDed.\n_-_ Thrown items and wand zaps now go through tall grass.\n_-_ Expanded what items bags can carry. Most alchemy produce can fit in a bag, magical holster now holds bombs.\n\n_-_ Caustic ooze now lasts a max of 20 turns.\n_-_ Bleeding damage is now more consistent.\n\n_-_ Adjusted the text for breaking paralysis.\n_-_ Adjusted various potion/plant/seed sprites.\n_-_ Healing now has an icon and description.\n_-_ Improved the layering system for raised terrain like grass.\n_-_ Added an ingame version indicator.\n_-_ Added a new indicator for when an item is not identified, but known to be uncursed.\n\n_-_ Improved payment & sync functions on Google Play version.\n\n_-_ Adjusted bone pile functionality to make it more clear that a spawning wraith means an item is cursed."
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed:\n_-_ Various rare crash and freeze bugs\n_-_ Various audio and visual bugs\n_-_ Sad Ghost attacking nonexistent enemies\n_-_ Various rare cases where item windows could stack\n_-_ Cases where projectiles would disappear\n_-_ Multiplicity curse duplicating projectiles\n_-_ Lucky enchant not correctly scaling with upgrades\n_-_ Various effects incorrectly working on dead characters\n_-_ Wands never appearing in heroes remains\n_-_ Remains rarely appearing inside bookcases on floor 20\n_-_ Wand of corruption doing nothing to corrupted enemies\n_-_ Augmented weapons rarely having inconsistent speed\n_-_ Scroll of upgrade revealing curses on unidentified items\n_-_ Item curses rarely not being revealed when they should be\n_-_ Assassin buffs not being cleared when they should in some cases"
      },
      {
        "title": "{{scenes.changesscene.language}}",
        "body": "Updated Translations\n\nUpdated translator credits\n\nAdded new language: Basque!"
      }
    ],
    "source": "v0_7_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.buffs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Wand of Transfusion",
        "body": "Wand of transfusion has been rebalanced, with an emphasis on making it much more useful in conjunction with weaker allies:\n\n_-_ Using the wand still costs 10% max hp\n\n_-_ Ally healing adjusted to 10% of user max HP + a flat 3 per level, from 30% + 3%/lvl missing hp\n\n_-_ Ally healing can now overheal up to whatever the max healing per shot is\n\n_-_ Undead damage is is now the same as ally healing, from 30% + 5%/lvl max hp\n\n_-_ Charming is now more powerful at higher wand levels\n\n_-_ All other transfusion functionality has been removed"
      },
      {
        "title": "Scroll of Teleportation",
        "body": "The scroll of teleportation has been buffed. It now prioritizes sending the user to rooms they have not seen yet, and can teleport to secret rooms."
      },
      {
        "title": "Scroll of Mirror Image",
        "body": "Scroll of mirror image has been adjusted to have more interactions with other items, but to also be less powerful at base:\n\n_-_ Scroll now spawns 2 images, down from 3\n\n_-_ Mirror images now attack with the hero's weapon, at 50% damage\n\n_-_ Images no longer fade after a successful attack, instead they pull enemy aggro\n\n_-_ Images start out invisible, have 1 hp, no blocking power, but do inherit some of the hero's evasion."
      },
      {
        "title": "Scroll of Terror",
        "body": "Terror now has it's duration reduced by 5 whenever damage is taken, rather than being removed entirely. Scroll of terror duration has been increased to 20 from 10.\n\nCharm now has it's duration reduced by 5 whenever damage is taken, rather than not losing any duration. Succubi have been given a life-drain ability in compensation, and various charming effects have had their durations adjusted."
      }
    ],
    "source": "v0_7_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.nerfs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Wand of Regrowth",
        "body": "Wand of regrowth will now cease producing plants if it is overused. Charges spent before it begins degrading will increase if the wand is upgraded. At +12 the wand will function infinitely.\n\nThis change is made to combat farming with low-levelled wands of regrowth. Especially with the alchemy changes this would be far too powerful. Infinite farming is still possible, but requires upgrades."
      },
      {
        "title": "Scroll of Retribution",
        "body": "The scroll of psionic blast is now known as the scroll of retribution:\n_-_ removed damage and stun penalty, now self-weakens instead\n_-_ now blinds enemies as well as the player\n_-_ damage dealt now scales with missing player HP. At very low HP scroll is still an instakill on most enemies\n\nScroll of psionic blast still exists however. It is now an exotic scroll!"
      },
      {
        "title": "Potion of Healing",
        "body": "_-_ Speed of healing effects (e.g. potion of healing) have been reduced slightly. Overall heal amounts unchanged."
      },
      {
        "title": "Honeypot",
        "body": "Bees were never intended to be used as a boss-killing tool by stacking many of them onto one area. This use has now been restricted:\n_-_ Bees are now hostile to eachother\n\nNote that the new alchemy system may have a recipe which helps calm angry bees down..."
      }
    ],
    "source": "v0_7_X_Changes"
  },
  {
    "title": "v0.6.5",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v0_6_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released May 3rd, 2018\n_-_ 32 days after Shattered v0.6.4\n\nv0.6.5 was the third major design iteration for glyphs, with the first being from Pixel Dungeon and the second from v0.4.0. In both of these earlier iterations glyphs had big trade-offs, which led many players to dislike or outright ignore them. I finally just decided to make them like enchantments. With that, plus the new augmentation functionality, armor finally had some of the variability in stats and effects that weapons had, though adding full blown armor types is still a common suggestion.\n\nI also made another attempt at designing the Berserker in v0.6.5. Prior to this update his death-defying rage would always trigger if it was available. That built-in safety net translated to a win rate that was hugely higher than the other subclasses, so I decided to make building rage and cheating death much harder to access. The Berserker retained his simple up-front gameplay, but started requiring investment in armor and rage management to access his power."
      },
      {
        "title": "Stone of Augmentation",
        "body": "The weightstone is now the runestone of augmentation!\n\nUsability on weapons unchanged, can still be used to enhance either speed or damage at the cost of the other.\n\nCan now be used on armor! Armor can be modified to enhance either defense or evasion, at the cost of the other.\n\nEvery shop now stocks a runestone of augmentation and an ankh, instead of one or the other."
      },
      {
        "title": "New Curses",
        "body": "Added 4 new curses:\n\n_-_ Friendly curse makes weapons sometimes charm both you and the enemy.\n_-_ Elastic curse lets weapons apply knockback, but reduces damage to 0.\n\n_-_ Bulk curse makes armor large, slowing movement through doorways.\n_-_ Overgrowth curse causes random plant effects when you are struck."
      },
      {
        "title": "New and Changed Badges",
        "body": "_-_ Added badges for winning with 3 challenges at once and 6 challenges at once.\n\n_-_ 'Death by glyph' badge is now 'death by deferred damage'.\n\n_-_ Removed rare monster slayer badge."
      },
      {
        "title": "Berserker",
        "body": "Even with recent nerfs the berserker is still much stronger than other subclasses. Rather than continually nerfing his existing mechanics, which makes the subclass unfun, I have instead opted to give him a small rework.\n\nThese changes focus on giving the berserker some of his old power back, but making it more difficult to access that power.\n\n_-_ Rage is built by taking physical damage\n_-_ Rage fades over time, lasts longer at low HP\n_-_ Rage builds faster with better armor\n_-_ Rage grants bonus damage, max of +50%\n_-_ Berserker now needs full rage to berserk\n_-_ Berserking no longer reduces max hp\n_-_ Berserk bonus shielding doubled\n_-_ Berserk bonus damage reduced to +50%\n_-_ Removed exhaustion damage penalty\n_-_ Berserker can't gain rage while recovering"
      }
    ],
    "source": "v0_6_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Glyph Changes",
        "body": "Glyphs were originally designed with the intention that taking no glyph should be a valid option. Now with augmenting armor, glyphs can be more about added bonuses, somewhat like enchantments. Several glyphs have been adjusted:\n\n_-_ Entanglement now only roots if you stand still.\n\n_-_ Potential no longer self-damages and grants charge more consistently.\n\n_-_ Viscocity now always defers some damage, instead of sometimes deferring all damage.\n\n_-_ Stone reworked. Now sets evasion to 0 and grants armor in proportion to evasion.\n\n_-_ Swiftness reworked. Now grants movement speed when no enemies are near.\n\n_-_ Viscocity is now a common glyph, Stone is now uncommon."
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "_-_ All bags now have 20 spaces. Previously only the default bag had 20, and the others had 12.\n\n_-_ Updated the sprites for runestones and throwing stones\n\n_-_ Loading screen transitions are now faster in many cases\n\n_-_ Improved the layout of translator credits in landscape"
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed:\n_-_ Various rare crash bugs\n_-_ Antimagic applying to elemental damage\n_-_ 'Happy end' badge not appearing in rankings\n_-_ 'Death from falling' badge not triggering\n_-_ Hero rarely appearing alive when dead\n_-_ Sungrass not interrupting resting at full hp\n_-_ Timekeeper's hourglass unusable at 1 charge\n_-_ Artifacts rarely appearing when blocked by a challenge\n_-_ Hero spending a turn before actually opening a lock\n_-_ Specific cases where an invisible hero would not surprise attack\n_-_ Shields granting full defense when hero does not have enough strength\n_-_ Piranha incorrectly being affect by vertigo\n_-_ Ambitious imp spawning on top of traps\n_-_ Enemies spawning faster than intended in specific cases"
      },
      {
        "title": "{{scenes.changesscene.language}}",
        "body": "Updated Translations"
      }
    ],
    "source": "v0_6_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.buffs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Lucky Enchantment",
        "body": "The Lucky enchant is a nice overall DPS increase, but comes at the cost of consistency. The problem is that with a bit of bad luck it's possible to do 0x damage many times in a row.\n\nLucky has been adjusted to reign in the extremes of bad luck, and to give a little more strategy to using it.\n\n_-_ Base chance to deal 2x damage reduced to 50% from 60%\n_-_ Each time 0x damage is dealt, the next hit will be much more likely to deal 2x damage"
      },
      {
        "title": "Warlock",
        "body": "Soul mark chance changed. Now has a 10% chance to activate per wand level, stacking multiplicatively, with a base of 10% at +0.\ne.g. +0 is 10%, +1 is 19%, +2 is 27%, etc.\n\nPrevious soul mark chance was 9% at base plus 6% per level, stacking linearly.\n\nThis substantially increases soul mark chance at wand levels +1 to +5"
      },
      {
        "title": "Huntress",
        "body": "Huntress ranged weapon durability boost now stacks with magical holster durability boost, for a total of 180% durability."
      }
    ],
    "source": "v0_6_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.nerfs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Wayward curse",
        "body": "Wayward's accuracy penalty was very extreme, often making it impossible to win fights without doors. Wayward should punish non-guaranteed attacks, but this extent of this has been lessened.\n\n_-_ Reduced wayward accuracy penalty by 50%"
      },
      {
        "title": "Skeletons",
        "body": "Skeletons have been adjusted to be more counterable with armor, and to give less inventory-clogging loot.\n\n_-_ Bone explosion damage up to 6-12 from 2-10\n_-_ Armor is now 2x effective against bone explosion, up from 0.5x\n\n_-_ Loot drop chance reduced to 1/8, from 1/5"
      },
      {
        "title": "Rogue Garb and Huntress Cloak",
        "body": "Eventually I want to totally overhaul class armors. In the meantime though, two of the armors are disproportionately powerful with mind vision, and need to be adjusted:\n\n_-_ Rogue's smoke bomb now has a max range of 8 and does not go through walls\n\n_-_ Huntress's spectral blades now have a max range of 12"
      }
    ],
    "source": "v0_6_X_Changes"
  },
  {
    "title": "v0.6.4",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v0_6_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released April 1st, 2018\n_-_ 46 days after Shattered v0.6.3\n\nv0.6.4 was a smaller update, mostly focused on additions and fixes following v0.6.3. Probably the most interesting content that came in v0.6.4 was the crossbow! This weapon was an attempt to fulfill the common request for an ammo-based ranged weapon, without actually having an ammo system in the game. I felt that an ammo system would be more cumbersome than it would be worth. Letting darts piggyback on an equipped weapon seemed like a great compromise.\n\nI also made some important changes to challenges in v0.6.4, primarily to make stacked challenge games a bit easier. This made high-challenge games more feasible without extreme luck, which led to a big increase in challenge interest among highly skilled players."
      },
      {
        "title": "Challenges",
        "body": "Challenges have received several major changes, with the goal of making them more fair and interesting.\n\n_-_ Challenges now have descriptions\n\n_-_ On diet now provides small rations, rather than removing all food\n_-_ Cloth armor is now allowed on faith is my armor\n_-_ Pharmacophobia is unchanged\n_-_ Barren land now allows seeds to drop, but they cannot be planted\n_-_ Swarm intelligence now draws nearby enemies, not all enemies\n_-_ Into darkness now limits light more harshly, but provides torches\n_-_ Forbidden runes now removes 50% of upgrade scrolls, and no other scrolls"
      },
      {
        "title": "Start game UI",
        "body": "The interface for starting and loading a game has been completely overhauled!\n\n_-_ Game now supports 4 save slots of any hero class, rather than 1 slot per class\n_-_ Hero select and challenge select are now more streamlined and informative\n_-_ Hero select is now a window, offering more flexibility of where games can be started\n_-_ More details are now shown for games in progress before they are loaded"
      },
      {
        "title": "New Weapons",
        "body": "Three new weapons have been added!\n\nThrowing spears are a basic tier 3 missile weapon, fishing spears have been reduced to tier 2. Tiers 2-5 now each have a basic missile weapon.\n\nThe crossbow is a tier 4 melee weapon which enhances darts! You'll do less damage up-front, but thrown darts will pack a punch!\n\nThe gauntlet is a tier 5 fast melee weapon, similar to the sai. Excellent for chaining combos or enchantments."
      }
    ],
    "source": "v0_6_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Inventory changes",
        "body": "Since the ranged weapon improvements in 0.6.3, inventory space has become a bit too congested. Rather than make a small change that only helps the issue for a few more updates, I have decided to make a larger-scale adjustment to available inventory space:\n\n_-_ The wand holster is now the magical holster, and can store missile weapons as well as wands.\n\n_-_ The seed pouch is now the velvet pouch, and can store runestones as well as seeds.\n\n_-_ Every hero now starts the game with an extra container."
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "_-_ It is now possible to back up game data using ADB backup on android 4.0+ and android auto-backup on android 6.0+. Runs in progress are not backed up to prevent cheating.\n\n_-_ Firebloom plants will no longer appear in garden rooms. Accidentally running into them is massively more harmful than any other plant.\n\n_-_ Mage and Warrior tutorial functionality has been removed, as more players found it confusing than helpful.\n\n_-_ Added a new visual effect to the loading screen\n\n_-_ Piranha treasure rooms now have a one tile wide buffer\n\n_-_ Bags are now unsellable\n\n_-_ The dwarf king is now immune to blindness\n\n_-_ Made adjustments to sending gameplay data. Data use should be slightly reduced."
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed:\n_-_ Crashes involving corrupted mimics\n_-_ Various rare crash bugs\n_-_ Various minor visual bugs\n_-_ Skeletons exploding when falling in chasms\n_-_ Thrown weapons lost when used on sheep\n_-_ Warden gaining benefits from rotberry bush\n_-_ Rare cases where music wouldn't play\n_-_ Unstable enchant not being able to activate venom"
      },
      {
        "title": "{{scenes.changesscene.language}}",
        "body": "Updated Translations"
      }
    ],
    "source": "v0_6_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.buffs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Timekeeper's Hourglass",
        "body": "The timekeeper's hourglass has been adjusted to cap at 10 charges, instead of 20, and to have a bit more power without upgrades:\n\n_-_ Number of charges halved\n_-_ 2x freeze duration per charge\n_-_ 5x stasis duration per charge\n_-_ Overall recharge speed increased at +0, unchanged at +10"
      },
      {
        "title": "Talisman of Foresight",
        "body": "The talisman of foresight now builds power for scrying slightly faster\n\n_-_ Charge speed increased by 20% at +0, scaling to 50% increased at +10\n_-_ Charge gain when discovering traps unchanged"
      }
    ],
    "source": "v0_6_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.nerfs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Paralysis changes",
        "body": "Paralysis is an extremely powerful debuff, and its ability to completely immobilize the player or an enemy while they are killed needs to be adjusted.\n\nChance to resist paralysis is now based on all recent damage taken while paralyzed, instead of each specific instance of damage separately.\n\nThis means that after taking around half current HP in damage, breaking from paralysis becomes very likely, and immediately re-applying paralysis will not reset this resist chance."
      },
      {
        "title": "Chasm changes",
        "body": "Dropping enemies into chasms is a very fun way to deal with enemies, but killing an enemy instantly and getting almost the full reward is simply too strong. This change should keep killing via chasms fun and useful, without it being as strong.\n\n_-_ Enemies killed via chasms now only award 50% exp"
      },
      {
        "title": "Seed adjustments",
        "body": "Sungrass is almost as effective as a potion of healing when used properly, which is extremely strong for a seed. I am increasing the time it takes to heal, so that hunger and combat while waiting can add some cost to the otherwise very powerful healing sungrass provides.\n\n_-_ Sungrass now grants healing significantly more slowly, scaling to ~40% speed at high levels\n_-_ Taking damage no longer reduces sungrass healing\n_-_ Sungrass healing no longer dissapears at full HP\n\nEarthroot is also problematic, as its 50% damage resist makes it an extremely potent tool against bosses, yet not so useful against regular enemies. My hope is that this change levels its power out over both situations.\n\n_-_ Earthroot now blocks up to a certain amount of damage, based on depth, rather than 50% damage"
      },
      {
        "title": "Potion of Healing",
        "body": "Heal potion drops have had their RNG bounded in shattered for a long time, but this bound was always fairly lax. This meant that people who wanted to slowly farm for potions could still amass large numbers of them. I have decided to reign this in more harshly.\n\n_-_ Health potion drops now lower in probability more quickly after potions have already been dropped from a given enemy type\n\nThis change should not seriously affect the average player, but does make hoarding health potions much less feasible."
      }
    ],
    "source": "v0_6_X_Changes"
  },
  {
    "title": "v0.6.3",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v0_6_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released February 14th, 2018\n_-_ 113 days after Shattered v0.6.2\n\nPrior to v0.6.3 thrown weapons broke on a single hit each and so weren't useful for much. I didn't want to just amp up their quantity though, as players would just horde them and use them against bosses. By lowering quantity but also giving thrown weapons durability, I was able to make them much more useful without making hoarding problematic.\n\nv0.6.3 is also an excellent case for why I run betas for every Shattered update. In the original beta for v0.6.3 thrown weapons were seriously overpowered, and threatened to make regular weapons pointless. I ended up significantly reducing their stats and quantity before the full release.\n\nThis update also demonstrates Shattered's ever-increasing scope and update size. Despite reworking a whole category of items, I ended up just calling this a minor update."
      },
      {
        "title": "Ranged Weapons Overhaul!",
        "body": "Ranged weapons have been completely overhauled!\n\n_-_ Quantity of ranged weapons decreased, however most ranged weapons now last for several uses before breaking.\n\n_-_ Ranged weapon effectiveness increased significantly.\n\n_-_ Ranged weapons are now dropped in more situations, and do not replace melee weapons.\n\n_-_ Existing ranged weapons reworked, 5 new ranged weapons added.\n\n_-_ Warrior now starts with throwing stones, rogue starts with throwing knives"
      },
      {
        "title": "Huntress",
        "body": "Huntress adjusted due to ranged weapon changes (note that this is not a full class rework):\n\n_-_ Huntress no longer has a chance to reclaim a single ranged weapon.\n\n_-_ Missile weapons now have 50% greater durability when used by the huntress.\n\n_-_ Boomerang dmg increased to 1-6 from 1-5\n_-_ Boomerang str req reduced to 9 from 10\n_-_ Knuckleduster dmg reduced to 1-5 from 1-6"
      },
      {
        "title": "Expanded Alchemy",
        "body": "It is now possible to use alchemy to tip darts!\n\n_-_ Every seed (except blandfruit) can now be combined with two darts to make two tipped darts.\n\n_-_ Tipped dart effects are similar to their potion/seed counterparts.\n\n_-_ Curare darts are now paralytic darts, and paralyze for 5 turns, up from 3\n\n_-_ Alchemy interface now features a recipes button to show you what you can create."
      },
      {
        "title": "Ring of Sharpshooting",
        "body": "Ring of Sharpshooting overhauled\n\n_-_ No longer grants bonus accuracy\n\n_-_ Now increases ranged weapon durability, instead of giving a chance to not consume them\n\n_-_ Now increases ranged weapon damage, scaling based on the weapon's initial damage."
      }
    ],
    "source": "v0_6_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Changes to debuffs and resistances",
        "body": "The game's resistance system has been totally overhauled, to allow for more flexibility and consistency.\n\nPreviously, if a character was resistant to something, its effect would be reduced by a random amount between 0% and 100%.\n\nNow, resistances are much less random, applying a specific reduction to harmful effects. Currently all resistances are 50%.\n\nResistances are also now much more consistent between different creatures. e.g. all non-organic enemies are now immune to bleed.\n\nA few things have been adjusted due to this:\n\n_-_ The Rotting Fist is now immune to paralysis.\n_-_ Psionic blast now deals 100% of current HP, instead of 100% of max HP.\n_-_ Damage from fire now scales with max HP, and is slightly lower below 40 max HP."
      },
      {
        "title": "Wand of Corrosion",
        "body": "Wand of venom is now wand of corrosion. This is primarily a visual rework, with only some changes to functionality:\n\n_-_ Wand now shoots bolts of caustic gas, instead of venom gas\n_-_ Venom debuff is now corrosion debuff, functionality unchanged\n\n_-_ Battlemage now inflicts ooze with a staff of corrosion, instead of poison."
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "_-_ Performance improvements to the fog of war & mind vision.\n\n_-_ Improved the consistency of how ranged traps pick targets.\n\n_-_ Weapons and armor can now be found upgraded and cursed. Overall curse chance unchanged.\n\n_-_ Each shop now always stocks 2 random tipped darts\n\n_-_ Starting weapons can no longer appear in hero's remains\n\n_-_ The ghost hero is no longer unaffected by all buffs, and is also immune to corruption"
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed:\n_-_ Various crash bugs\n_-_ Serious memory leaks on android 8.0+\n_-_ Rankings not retaining challenges completed\n_-_ Scroll of psionic blast debuffing a dead hero\n_-_ Rot lashers not being considered minibosses\n_-_ Wand of corruption ignoring NPCs\n_-_ NPCs being valid targets for assassin\n_-_ Wand of frost battlemage effect not activating as often as it should.\n_-_ Items in the alchemy window rarely being lost\n_-_ Various minor visual bugs"
      },
      {
        "title": "{{scenes.changesscene.language}}",
        "body": "In English:\n_-_ Fixed inconsistent text when equipping cursed artifacts\n\nUpdated Translations"
      }
    ],
    "source": "v0_6_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.buffs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Ring of Elements",
        "body": "Thanks to the increased flexibility of the improved resistance system, buffing the ring of elements is now possible!\n\n_-_ Now reduces the duration and damage of harmful effects significantly more at higher levels.\n\n_-_ Rather than granting a chance to resist elemental/magic damage, ring now grants a set percentage resistance to these effects, which increases each level.\n\n_-_ Ring now applies to more elemental/magical effects than before."
      },
      {
        "title": "Warlock",
        "body": "The warlock is underperforming relative to the battlemage at the moment, and so he is getting an adjustment to his ability.\n\nThis should hopefully both increase his power, and further encourage investing upgrades in wands.\n\n_-_ Reduced the base soul mark chance by 40%\n_-_ Increased soul mark chance scaling by 100%\n\nSoul mark chance reaches pre-adjustment levels at a +2 wand, and grows from there."
      },
      {
        "title": "Minor Wand buffs",
        "body": "Wand of Corruption:\n_-_ Reduced the corruption resistance of wraiths by ~40%\n_-_ Enemies now drop their loot (including ranged weapons) when corrupted.\n_-_ If an enemy is immune to a particular debuff, corruption will now try to give a different debuff, instead of doing nothing.\n\nWand of Corrosion:\n_-_ Corrosion damage growth will continue at 1/2 speed when the damage cap is reached, rather than stopping completely."
      },
      {
        "title": "Weapon and Glyph buffs",
        "body": "Weapons with non-standard accuracy are generally weak, so they have been buffed across the board:\n\n_-_ Flail accuracy penalty reduced by 10%\n_-_ Handaxe accuracy bonus increased by 9.5%\n_-_ Mace accuracy bonus increased by 8%\n_-_ BattleAxe accuracy bonus increased by 6.5%\n_-_ WarHammer accuracy bonus increased by 5%\n\nGlyph Buffs:\n_-_ Glyph of obfuscation no longer reduces damage blocking, but is also less powerful.\n_-_ Glyph of entanglement now gives more herbal armor, and root duration decreases at higher armor levels."
      }
    ],
    "source": "v0_6_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.nerfs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Berserker",
        "body": "The previous berserker nerf from 0.6.2 had little effect on his overall winrate, so I'm trying again with a different approach, based around having a permanent penalty for each use of berserk.\n\n_-_ Reverted exhaustion nerf from 0.6.2\n\n_-_ Decreased lvls to recover rage to 2 from 3\n_-_ Berserking now reduces max health by 20%"
      },
      {
        "title": "Ring of Evasion",
        "body": "The ring of evasion has always been a very powerful ring, but the recent freerunner rework has increased the power of evasiveness in general, making the ring overbearingly strong.\n\nEvasion synergy has been adjusted:\n_-_ Ring of evasion no longer synergizes as strongly with freerunner or armor of swiftness.\n_-_ Previously their affects would multiply together, they now add to eachother instead.\n\nAnd the ring itself has been nerf/simplified:\n_-_ Ring of evasion no longer grants stealth"
      }
    ],
    "source": "v0_6_X_Changes"
  },
  {
    "title": "v0.6.2",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v0_6_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released October 24th, 2017\n_-_ 70 days after Shattered v0.6.1\n\nBefore v0.6.2 secret rooms weren't a purposeful part of level generation, they occurred when the levelgen algorithm randomly hid all of the doors leading to a room. This caused a lot of problems, as secrets were often easy to find, but could also sometimes hide important progression items! I changed this to make secret rooms more deliberate, which let me fine tune their rewards and difficulty of discovery.\n\nThis update also featured a proper rework for the Rogue! The cloak of shadows from v0.2.0 was kept, and I made a bunch of changes focused on consolidating his benefits, which did a lot to make the Rogue's strengths more pronounced and focused.\n\nLastly, v0.6.2 (and v0.6.1) included some important AI changes that made character behaviour much more consistent when allies are concerned. This paved the way for ally additions in future updates."
      },
      {
        "title": "Dungeon Secrets!",
        "body": "The secrets of the dungeon have been totally redesigned!\n\n_-_ Regular rooms can no longer be totally hidden\n\n_-_ 12 new secret rooms added, which are always hidden\n\n_-_ Hidden doors are now harder to find automatically\n\n_-_ Searching now consumes 6 turns of hunger, up from 2.\n\nThis is a big adjustment to how secrets work in the dungeon. The goal is to make secrets more interesting, harder to find, and also more optional."
      },
      {
        "title": "Rogue Rework!",
        "body": "The rogue has been reworked! His abilities have received a number of changes to make his strengths more pronounced and focused.\n\nThese abilities have been _removed:_\n_-_ Gains evasion from excess strength on armor\n_-_ Gains hunger 20% more slowly\n_-_ Identifies rings by wearing them\n_-_ Has an increased chance to detect secrets\n\nThese abilities have been _added:_\n_-_ Searches in a wider radius than other heroes\n_-_ Is able to find more secrets in the dungeon\n\nMake sure to check out the Cloak of Shadows and Dagger changes as well."
      },
      {
        "title": "Rogue Subclasses Rework!",
        "body": "Both of the rogue's subclasses has been reworked, with an emphasis on more powerful abilities that need more interaction from the player.\n\n_The Assassin:_\n_-_ No longer gains a free +25% damage on surprise attacks\n_-_ Now prepares for a deadly strike while invisible, the longer he waits the more powerful the strike becomes.\n_-_ Charged attacks have special effects, such as blinking to the target and dealing bonus damage to weakened enemies.\n\n_The Freerunner:_\n_-_ No longer gains movement speed when not hungry or encumbered\n_-_ Now gains 'momentum' as he runs. Momentum increases evasion and movement speed as it builds.\n_-_ Momentum is rapidly lost when standing still.\n_-_ Evasion gained from momentum scales with excess strength on armor."
      },
      {
        "title": "Trap Overhaul!",
        "body": "Most of the game's traps have received changes, some have been overhauled entirely!\n\n_-_ Removed Spear and Paralytic Gas Traps\n_-_ Lightning Trap is now Shocking and Storm traps\n_-_ Elemental Traps now all create fields of their element\n_-_ Worn and Poison Trap are now Worn and Poison Dart Trap\n_-_ Dart traps, Rockfall Trap, and Disintegration Trap are now always visible, but attack at a range\n_-_ Warping Trap reworked, no longer sends to previous floors\n_-_ Gripping and Flashing Traps now never deactivate, but are less harmful\n\n_-_ Tengu now uses Gripping Traps\n\n_-_ Significantly reduced instances of items appearing ontop of item-destroying traps"
      },
      {
        "title": "Chest Adjustments",
        "body": "_-_ Crystal chests are now opened by crystal keys.\n\n_-_ Golden chests now sometimes appear in the dungeon, containing more valuable items."
      },
      {
        "title": "New Key Display",
        "body": "The key display has been overhauled!\n\n_-_ Each key type now has its own icon, instead of all special keys being shown as golden.\n\n_-_ Can now display up to 6 keys, up from 3. After 3 keys the key icons will become smaller.\n\n_-_ Button background now dims as keys are collected, for added visual clarity."
      }
    ],
    "source": "v0_6_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Wand of Corruption",
        "body": "The Wand of Corruption has been reworked!\n\n_-_ Corruption resistance is now based on enemy exp values, not max HP. Low HP and debuffs still reduce enemy corruption resistance.\n\n_-_ Wand now only spends 1 charge per shot, and inflicts debuffs on enemies if it fails to corrupt. Debuffs become stronger the closer the wand got to corrupting.\n\n_-_ Corrupted enemies are now considered by the game to be ally characters.\n\n_-_ Corrupted enemies award exp immediately as they are corrupted.\n\nThese changes are aimed at making the wand more powerful, and also less of an all-in wand. Wand of Corruption is now useful even if it doesn't corrupt an enemy."
      },
      {
        "title": "AI and Enemy Changes",
        "body": "_-_ Characters now have an internal alignment and choose enemies based on that. Friendly characters should now never attack eachother.\n\n_-_ Injured characters will now always have a persistent health bar, even if they aren't being targeted.\n\n_-_ Improved enemy emote visuals, they now appear more frequently and there is now one for losing a target.\n\n_-_ Enemies now always lose their target after being teleported."
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "_-_ Buff icons can now be tinted, several buffs take advantage of this to better display their state.\n\n_-_ Wands that fire magical bolts now push on their detonation area, opening doors and trampling grass.\n\n_-_ Crystal chest rooms will now always have a different item type in each chest.\n\n_-_ Burning and freezing now destroy held items in a more consistent manner.\n\n_-_ Reduced enemies in dark floors to 1.5x, from 2x.\n_-_ Increased the brightness of the fog of war.\n_-_ Various internal code improvements.\n_-_ Added a new interface and graphics for alchemy.\n_-_ Zooming is now less stiff at low resolutions.\n_-_ Improved VFX when items are picked up.\n_-_ Improved older updates in the changes list.\n_-_ Game now mutes during phone calls on android 6.0+"
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed:\n_-_ Various crash bugs\n_-_ Various exploits players could use to determine map shape\n_-_ Artifacts sometimes removed from quickslot when equipped\n_-_ Items removed from quickslots when containers are bought\n_-_ Swapping misc items not working with a full inventory\n_-_ Enemies sometimes not waking from sleep\n_-_ Swarms not duplicating over hazards\n_-_ Black bars on certain modern phones\n_-_ Action button not persisting between floors\n_-_ Various bugs with multiplicity curse\n_-_ Various minor visual bugs\n_-_ Plants not updating terrain correctly\n_-_ Enemies spawning ontop of exit stairs\n_-_ Evil Eyes sometimes skipping beam chargeup\n_-_ Warrior's seal being disabled by armor kit\n_-_ Gladiator being able to combo non-visible enemies\n_-_ Music volume being ignored in certain cases\n_-_ Game music not correctly pausing on android 2.2/2.3\n_-_ Game failing to save in rare cases"
      },
      {
        "title": "{{scenes.changesscene.language}}",
        "body": "In English:\n_-_ Improved some common game log entries\n_-_ Fixed a typo when enemies die out of view\n_-_ Fixed a typo in the ghost hero's introduction\n_-_ Fixed a typo in dirk description\n_-_ Fixed various text errors with venom\n\n_-_ Translation Updates\n_-_ Various Translation Updates\n_-_ Added new language: _Turkish_\n_-_ New Language: _Czech_"
      }
    ],
    "source": "v0_6_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.buffs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "CLoak of Shadows",
        "body": "As part of the rogue rework, the cloak of shadows has been significantly buffed:\n\n_-_ Max charges have been halved, however each charge is roughly twice as useful.\n_-_ As there are half as many charges total, charge rate is effectively increased.\n_-_ Cooldown mechanic removed, cloak can now be used multiple times in a row.\n_-_ Cloak levelling progression changed, it is now much more dependant on hero level\n\nThese changes should let the rogue go invisible more often, and with more flexibility."
      },
      {
        "title": "Sneak Attack Weapons",
        "body": "As part of the rogue rework, sneak attack weapons have been buffed:\n\n_-_ Dagger sneak attack minimum damage increased to 75% from 50%.\n_-_ Dirk sneak attack minimum damage increased to 67% from 50%\n_-_ Assassin's blade sneak attack minimum damage unchanged at 50%\n\nThis change should hopefully give the rogue some needed earlygame help, and give him a more clear choice as to what item he should upgrade, if no items were found in the dungeon."
      },
      {
        "title": "Flail",
        "body": "The flail's downsides were too harsh, so one of them has been changed both to make its weaknesses more centralized and to hopefully increase its power.\n\n_-_ Flail no longer attacks at 0.8x speed, instead it has 20% reduced accuracy."
      },
      {
        "title": "Potion Adjustments",
        "body": "Potion of Purification buffed:\n_-_ Drinking effect now lasts for 20 turns, up from 15.\n_-_ Drinking now provides immunity to all area-bound effects, not just gasses.\n\nPotion of Frost buffed:\n_-_ Now creates a freezing field which lasts for several turns."
      }
    ],
    "source": "v0_6_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.nerfs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Berserker",
        "body": "The Berserker's survivability and power have been reduced to help bring him into line with the other subclasses:\n\n_-_ Bonus damage from low health reduced significantly when below 50% HP. 2x damage while berserking is unchanged.\n\n_-_ Turns of exhaustion after berserking increased to 60 from 40. Damage reduction from exhaustion stays higher for longer."
      },
      {
        "title": "Heroes Remains",
        "body": "_-_ Remains can no longer contain progression items, such as potions of strength or scrolls of upgrade.\n\n_-_ All upgradeable items dropped by remains are now capped at +3 (+0 for artifacts)\n\nThe intention for remains is so a previously failed run can give a nice surprise and tiny boost to the next one, but these items are both too strong and too easy to abuse.\n\nIn compensation, it is now much less likely to receive gold from remains, unless that character died with very few items."
      }
    ],
    "source": "v0_6_X_Changes"
  },
  {
    "title": "v0.6.1",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v0_6_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.new}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released August 15th, 2017\n_-_ 72 days after Shattered v0.6.0\n\nv0.6.1 was light on core game content, but made some critical improvements to the new player experience by expanding the journal system. I really wanted to make the player feel less compelled to seek out external guides for Shattered, and so I wrote up an in-game guide that pointed the player in the right direction without spoiling too much.  The previous system used signposts at the start of each floor, which were the same every run and couldn't be read at any time.\n\nv0.6.1 also overhauled the changes screen, which you're viewing right now! Long text-based changelogs just don't work on mobile screens, as there's much less screen real-estate to work with. I didn't want Shattered's changelog to be a big wall of text, but I also didn't want to abbreviate lots of details. The solution was to keep the full text, but hide it behind categories and icons!"
      },
      {
        "title": "Journal Additions",
        "body": "_-_ Overhauled the Journal window with loads of new functionality\n\n_-_ Added a completely overhauled tutorial experience, which replaces the existing signpost system.\n\n_-_ Massively expanded the items catalog, now contains every identifiable item in the game."
      },
      {
        "title": "Badge Changes",
        "body": "_-_ Added new badges for identifying all weapons, armor, wands, and artifacts.\n\n_-_ All identification-based badges are now tied to the new item list system, and progress for them will persist between runs.\n\n_-_ Removed the Night Hunter badge\n\n_-_ The 'Many Deaths' badge now covers all death related badges, previously it was not covering 2 of them.\n\n_-_ Reduced the numbers of games needed for the 'games played' badges from 10/100/500/2000 to 10/50/250/1000\n\n_-_ Blank badges shown in the badges menu are now accurate to how many badges you have left to unlock."
      },
      {
        "title": "Dungeon Changes",
        "body": "_-_ Added 5 new regional rooms\n_-_ Added two new uncommon room types\n_-_ Added a new type of tunnel room\n\n_-_ Level layouts now more likely to be dense and interconnected.\n\n_-_ Tunnels will now appear more consistently.\n\n_-_ Ascending stairs, descending stairs, and mining no longer increase hunger."
      },
      {
        "title": "Ring of Energy",
        "body": "_-_ Added the ring of energy (rework of the ring of magic, which was removed in v0.3.0)."
      },
      {
        "title": "Sprites",
        "body": "New sprites for the following:\n_-_ Chests & Mimics\n_-_ Darts\n_-_ Javelins\n_-_ Tomahawks"
      }
    ],
    "source": "v0_6_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.changes}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Ring Mechanics Changes",
        "body": "Rings now handle upgrades and curses more similarly to other items:\n\n_-_ Rings are now found at +0, down from +1, but are more powerful to compensate.\n\n_-_ Curses no longer affect ring upgrades, it is now impossible to find negatively upgraded rings.\n\n_-_ Cursed rings are now always harmful regardless of their level, until the curse is cleansed.\n\n_-_ Scrolls of upgrade have a chance to remove curses on a ring, scrolls of remove curse will always remove the curse."
      },
      {
        "title": "Ring of Wealth",
        "body": "The ring of wealth is getting a change in emphasis, moving away from affecting items generally, and instead affecting item drops more strongly.\n\n_-_ No longer grants any benefit to item spawns when levels are generated.\n\n_-_ Now has a chance to generate extra loot when defeating enemies.\n\nI'm planning to make further tweaks to this item in future updates."
      },
      {
        "title": "Potion of Healing",
        "body": "Health Potions are getting a changeup to make hoarding and chugging them less effective, and to encourage a bit more strategy than to just drink them on the verge of death.\n\n_-_ Health potions now heal in a burst that fades over time, rather than instantly.\n\n_-_ Health potions now heal more than max HP at low levels, and slightly less than max HP at high levels.\n\nMake sure to read the dew vial changes as well."
      },
      {
        "title": "Dew Vial",
        "body": "The dew vial (and dew) are having their healing abilities enhanced to improve the availability of healing in the sewers, and to help offset the health potion changes.\n\n_-_ Dew drops now heal 5% of max HP\n\n_-_ Dew vial now always spawns on floor 1\n\n_-_ The dew vial is now full at 20 drops, drinking heals 5% per drop and is instantaneous.\n\n_-_ Dew will always be collected into an available vial, even if the hero is below full HP.\n\n_-_ When drinking from the vial, the hero will now only drink as many drops as they need to reach full HP."
      },
      {
        "title": "AI Changes",
        "body": "_-_ Improvements to pathfinding. Characters are now more prone to take efficient paths to their targets, and will prefer to wait instead of taking a very inefficient path.\n\n_-_ Characters will now more consistently decide who to attack based on distance and who they are being attacked by."
      },
      {
        "title": "{{scenes.changesscene.bugfixes}}",
        "body": "Fixed:\n_-_ Issues with Android 7.0+ multi-window\n_-_ Rare stability issues on certain devices\n_-_ Numerous rare crash and freeze bugs\n_-_ Chasm death not showing in rankings\n_-_ Resting icon sometimes not appearing\n_-_ Various minor graphical bugs\n_-_ The ambitious imp rarely blocking paths\n_-_ Berserk prematurely ending after loading\n_-_ Mind vision not updating while waiting\n_-_ Troll blacksmith destroying broken seal\n_-_ Wands always being uncursed by upgrades\n_-_ Various bugs with Evil Eyes\n_-_ Thieves being able to escape while visible\n_-_ Enemies not visually dying in rare cases\n_-_ Visuals flickering while zooming on low resolution devices.\n_-_ Various minor bugs with the buff indicator\n_-_ Sleep-immune enemies being affected by magical sleep\n_-_ Sad Ghost being affected by corruption\n_-_ Switching places with the Sad Ghost over chasms causing the hero to fall"
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "_-_ Completely overhauled the changes scene (which you're currently reading!)\n_-_ Item and enemy spawn RNG is now more consistent. Should prevent things like finding 4 crabs on floor 3.\n_-_ The compass marker now points toward entrances after the amulet has been acquired.\n_-_ Improved quickslot behaviour when items are removed by monks or thieves.\n_-_ Allies are now better able to follow you through bosses.\n_-_ Lloyd's Beacon's return function is no longer blocked by none-hostile creatures.\n_-_ Performance tweaks on devices with 2+ cpu cores\n_-_ Stepping on plants now interrupts the hero\n_-_ Improved potion and scroll inventory icons\n_-_ Increased landscape width of some windows\n_-_ Un-IDed artifacts no longer display charge"
      },
      {
        "title": "{{scenes.changesscene.language}}",
        "body": "Fixed in English:\n_-_ Missing capitalization in Prison Guard text\n_-_ Typo when trying a locked chest with no key\n_-_ Missing period in alarm trap description\n\n_-_ Added new Language: _Catalan_\n\n_-_ Various translation updates"
      }
    ],
    "source": "v0_6_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.buffs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Unstable Spellbook",
        "body": "The Unstable spellbook wasn't really worth upgrading, so it's getting some new effects to make it worth investing in!\n\n_-_ Infusing a scroll into the unstable spellbook will now grant a unique empowered effect whenever that scroll's spell is cast from the book.\n\nTo compensate, charge mechanics have been adjusted:\n\n_-_ Max charges reduced from 3-8 to 2-6\n\n_-_ Recharge speed has been reduced slightly"
      },
      {
        "title": "Dried Rose",
        "body": "The ghost hero summoned by the rose is now much more capable and is also much less temporary:\n\n_-_ Ghost can now be equipped with a weapon and armor and uses them just like the hero.\n_-_ Ghost no longer takes damage over time as long as the rose remains equipped.\n_-_ Ghost health increased by 10\n_-_ Ghost now has a persistent HP bar\n_-_ Ghost can now follow you between floors\n\nHowever:\n\n_-_ Ghost no longer gains damage and defense from rose levels, instead gains strength to use better equipment.\n_-_ Rose no longer recharges while ghost is summoned\n_-_ Rose takes 25% longer to fully charge"
      },
      {
        "title": "Inventory",
        "body": "_-_ Inventory space increased from 19 slots to 20 slots.\n\n_-_ Gold indicator has been moved to the top-right of the inventory window to make room for the extra slot."
      }
    ],
    "source": "v0_6_X_Changes"
  },
  {
    "title": "{{scenes.changesscene.nerfs}}",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Horn of Plenty",
        "body": "The Horn of Plenty was providing a bit too much value in the earlygame, especially without upgrades:\n\n_-_ Charge Speed reduced, primarily at lower levels:\n-20% at +0\n-7.5% at +10\n\n_-_ Upgrade rate adjusted, Food now contributes towards upgrades exactly in line with how much hunger it restores. This means smaller food items will contribute more, larger ones will contribute less. Rations still grant exactly 1 upgrade each."
      },
      {
        "title": "Ring of Might",
        "body": "The Ring of Might's strength bonus is already extremely valuable, having it also provide an excellent health boost was simply too much:\n\n_-_ Health granted reduced from +5 per upgrade to +3.5% of max hp per upgrade.\n\nThis is a massive reduction to its earlygame health boosting power, however as the player levels up this will improve. By hero level 26 it will be as strong as before this change."
      },
      {
        "title": "Ethereal Chains",
        "body": "The ability for Ethereal Chains to pull you literally anywhere limits design possibilities for future updates, so I've added a limitation.\n\n_-_ Ethereal chains now cannot reach locations the player cannot reach by walking or flying. e.g. the chains can no longer reach into a locked room.\n\n_-_ Ethereal chains can now reach through walls on boss floors, but the above limitation still applies."
      }
    ],
    "source": "v0_6_X_Changes"
  },
  {
    "title": "v0.6.0",
    "major": true,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released June 4th, 2017\n_-_ 116 days after Shattered v0.5.0\n\nv0.6.0 was another major content change focused on the dungeon, this time to level generation! After v0.6.0 rooms were able to specify their own shape and size before the levelgen algorithm then tried to fit them all together. Previously levelgen would create the shape of a level first and then try to place rooms in that shape.\n\nI'm really proud of this levelgen algorithm even to this day. v0.6.0 both improved levelgen on its own and paved the way for future improvements in updates like v0.6.2 and v0.9.1.\n\nI feel v0.6.0 also represents the start of another era in Shattered's development. While Shattered was still missing some big updates (most notably v0.8.0), after v0.6.0 Shattered started to resemble its current incarnation more than the original Pixel Dungeon."
      },
      {
        "title": "Levelgen Overhaul!",
        "body": "Level creation algorithm overhauled!\n\n_-_ Levels are now much less box-shaped\n_-_ Sewers are now smaller, caves+ are now larger\n_-_ Some rooms can now be much larger than before\n_-_ Added 8 new standard room types, and loads of new standard room layouts\n\n_-_ Reduced number of traps in later chapters"
      },
      {
        "title": "Light Source Buffs",
        "body": "_-_ Light sources now grant significantly more vision\n_-_ Light from torches now lasts 20% longer\n_-_ Slightly increased visibility on floor 22+\n_-_ Floor 21 shop now sells 3 torches, up from 2"
      },
      {
        "title": "Food Buffs",
        "body": "_-_ Meat and small rations are 50% more filling\n_-_ Pasties and blandfruit are 12.5% more filling"
      },
      {
        "title": "Tier-5 Weapon Buffs",
        "body": "_-_ Greataxe base damage increased by ~22%\n_-_ Greatshield base damage increased by ~17%"
      },
      {
        "title": "Enchant and Glyph Balance Changes",
        "body": "_-_ Vampiric enchant lifesteal reduced by 20%\n\nLucky enchant rebalanced:\n_-_ now deals 2x/0x damage, instead of min/max\n_-_ base chance to deal 2x increased by ~10%\n\nGlyph of Viscosity rebalanced:\n_-_ proc chance reduced by ~25% \n_-_ damage over time reverted from 15% to 10%\n\n_-_ Glyph of Entanglement root time reduced by 40%\n\nGlyph of Potential rebalanced:\n_-_ self-damage no longer scales with max hp\n_-_ grants more charge at higher levels"
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "_-_ Visiting floor 21 before completing the imp quest no longer prevents his shop from spawning\n\n_-_ Floor 2 entry doors are now only hidden for new players\n\n_-_ Falling damage tweaked to be less random\n\n_-_ Resume indicator now appears in more cases"
      }
    ],
    "source": "v0_6_X_Changes"
  },
  {
    "title": "v0.5.0",
    "major": true,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released February 8th, 2017\n_-_ 115 days after Shattered v0.4.3\n_-_ 233 days after Shattered v0.4.0\n\nv0.5.0 was the first major update that didn't focus on a category of items, instead it was all about the game's visuals! This visual overhaul was a very important update for Shattered, as it created an immediate visual difference between it and the original Pixel Dungeon. At this stage Shattered was starting to become less of an addition to Pixel Dungeon and more of its own game in the same spirit. Having an updated set of graphics really helped sell people on this idea.\n\nv0.5.0 was also Shattered's longest-developed update yet. While I don't think there was much I could do about this for v0.5.0 and v0.6.0, it started an unfortunate trend of major updates taking up to half a year! I eventually broke this trend in v0.9.0 by splitting these larger updates into smaller parts."
      },
      {
        "title": "New Dungeon Visual Style!",
        "body": "_-_ Walls and some terrain now have depth\n_-_ Characters & items are raised & cast shadows\n_-_ Added a visible tile grid in the settings menu"
      },
      {
        "title": "Equipment Balance Changes",
        "body": "_-_ Quarterstaff armor bonus increased from 2 to 3\n\n_-_ Wand of Frost damage against chilled enemies reduced from -7.5% per turn of chill to -10%\n\n_-_ Wand of Transfusion self-damage reduced from 15% max hp to 10% max hp per zap\n\n_-_ Dried Rose charges 20% faster and the ghost hero is stronger, especially at low levels"
      },
      {
        "title": "Glyph Balance Changes",
        "body": "_-_ Glyph of Entanglement activates less often but grants significantly more herbal armor\n\n_-_ Glyph of Stone armor bonus reduced from 2+level to 0+level\n\n_-_ Glyph of Antimagic magical damage resist reduced from 50% of armor to 33% of armor\n\n_-_ Glyph of Viscosity damage rate increased from 10% of deferred damage to 15%"
      },
      {
        "title": "{{scenes.changesscene.language}}",
        "body": "_-_ Added new Language: Esperanto\n_-_ Added new Language: Indonesian\n"
      }
    ],
    "source": "v0_5_X_Changes"
  },
  {
    "title": "v0.4.X",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v0_4_X_Changes"
  },
  {
    "title": "v0.4.3",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released October 16th, 2016\n_-_ 37 days after Shattered v0.4.2\n\nv0.4.3 was a small update that mostly focused on more technical changes. With all the internal changes that v0.4.2 brought there were lots of new bugs, and I didn't want to make players wait all the way until the release of v0.5.0 to get fixes for them.\n\nWhile it doesn't affect the content of the game, I also massively improved how Shattered is built from its source code in v0.4.2 and v0.4.3. This makes Shattered easier to compile for people who want to work with its open source, and also results in a compiled game that's a bit smaller and more efficient."
      },
      {
        "title": "Technical Improvements",
        "body": "_-_ Added rankings and hall of heroes sync via Google Play Games, for the Google Play version of Shattered.\n\n_-_ Added Power Saver mode in settings\n_-_ Download size reduced by ~25%\n_-_ Game now supports small screen devices\n_-_ Performance improvements\n_-_ Improved variety of level visuals"
      },
      {
        "title": "Balance Changes",
        "body": "_-_ Flail max damage increased by ~15%\n_-_ Wand of Frost damage reduction increased from 5% per turn of chill to 7.5%\n_-_ Ring of Furor speed bonus reduced by ~15% for slow weapons, ~0% for fast weapons\n_-_ Reduced sacrificial curse bleed by ~33%\n_-_ Reworked glyph of brimstone, now grants shielding instead of healing\n_-_ Reworked glyph of stone, now reduces speed in doorways\n_-_ Thrown potions now trigger traps and plants"
      }
    ],
    "source": "v0_4_X_Changes"
  },
  {
    "title": "v0.4.2",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released September 9th, 2016\n_-_ 46 days after Shattered v0.4.1\n\nv0.4.2 was an update almost entirely focused on technical improvements in preparation for v0.5.0 and v0.6.0. I knew that I wanted the game to be able to support bigger maps and more complex graphics.\n\nThe most user-visible change in this update was the decoupling of Shattered's display logic and gameplay logic. This doubled the amount of processor power that the game had access to and meant that the game wouldn't freeze or hitch if gameplay logic was taking a while. This made the game run much smoother.\n\nBehind the scenes, the biggest changes were probably to various bits of game logic that assumed a constant map size of 32x32. After v0.4.2 many of these operations were made more efficient, and could work on variably sized maps, up to a new theoretical max of about 144x144."
      },
      {
        "title": "Technical Improvements",
        "body": "_-_ Many general performance improvements\n_-_ Game now uses 2 CPU cores, up from 1\n_-_ Reduced hitching on many devices\n_-_ Framerate improvements for older devices\n_-_ Game size reduced by ~10%"
      },
      {
        "title": "Balance Changes",
        "body": "_-_ Spear and Glaive damage reduced\n_-_ Runic blade damage reduced\n_-_ Grim enchant now procs more often\n_-_ Glyph of stone adds more weight\n_-_ Glyph of potential procs less often\n_-_ Wand of Fireblast less dangerous to caster\n_-_ Wand of Pris. Light reveal area reduced\n_-_ Ring of Wealth slightly more effective\n_-_ Ring of Sharpshooting gives more accuracy"
      }
    ],
    "source": "v0_4_X_Changes"
  },
  {
    "title": "v0.4.1",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released July 25th, 2016\n_-_ 35 days after Shattered v0.4.0\n\nv0.4.1 was a direct followup to v0.4.0. I wanted to address various balance issues that arose as a consequence of the weapon overhaul. Upgrading armor was already seen as optional by many players prior to v0.4.0, and so after v0.4.0 armor was beginning to be seen as almost useless! I had always intended to try and better balance armor vs. weapons, but after v0.4.0 I realized that I needed to make it a top priority.\n\nAside from the obvious numbers changes in this update, I also made armor much more reliable. In Shattered damage calculations have always used a 'triangular distribution', where the middle value is the most likely result, and the max or min are quite rare. Armor didn't use this prior to v0.4.1, which meant that even highly upgraded armor could be quite unreliable. Since v0.4.1, and other updates like v0.8.0, I now feel that armor is well-balanced versus weapons."
      },
      {
        "title": "Item Changes pt.1",
        "body": "Armor and Enemy Balance Changes:\n_-_ Armor now has a min damage block value\n_-_ Armor gains more blocking from upgrades\n_-_ Prison+ enemy damage increased\n_-_ Evil Eyes reworked\n_-_ Brimstone glyph healing reduced\n\nClass Balance Changes:\n_-_ Mage's Staff melee damage increased\n_-_ Mage's Staff can now preserve one upgrade\n_-_ Cloak of Shadows buffed at lower levels\n_-_ Some Battlemage effects changed\n\nWand Balance Changes:\n_-_ All wands damage adjusted/increased\n_-_ Upgraded wands appear slightly less often\n_-_ Wand of Lightning bonus damage reduced\n_-_ Wand of Fireblast uses fewer charges\n_-_ Wand of Venom damage increases over time\n_-_ Wand of Prismatic Light bonus damage reduced\n_-_ Corrupted enemies live longer & no longer attack eachother\n_-_ Wands in the holster now charge faster"
      },
      {
        "title": "Item Changes pt.2",
        "body": "Ring Balance Changes:\n_-_ Ring of Force weaker at 18+ strength, stronger otherwise\n_-_ Ring of Tenacity reduces more damage\n_-_ Ring of Wealth secret rewards adjusted\n_-_ Ring of Evasion now works consistently\n\nArtifact Balance Changes:\n_-_ Dried Rose charges faster, ghost HP up\n_-_ Horn of Plenty now charges on exp gain\n_-_ Master Thieves Armband levels faster\n_-_ Sandals of Nature level faster\n_-_ Hourglass uses fewer charges at a time\n_-_ Horn of Plenty adjusted, now stronger\n\nWeapon Balance Changes:\n_-_ Lucky enchant deals max dmg more often\n_-_ Dazzling enchant now cripples & blinds\n_-_ Flail now can't surprise attack, damage increased\n_-_ Extra reach weapons no longer penetrate\n_-_ Runic blade damage decreased"
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "_-_ Added a new journal button with key display\n_-_ Keys now exist in the journal, not inventory\n_-_ Improved donator menu button visuals\n_-_ Increased the efficiency of data storage\n_-_ Chasms now deal less damage, but bleed\n_-_ Many shop prices adjusted\n_-_ Pirahna rooms no longer give cursed gear"
      }
    ],
    "source": "v0_4_X_Changes"
  },
  {
    "title": "v0.4.0",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released June 20th, 2016\n_-_ 50 days after Shattered v0.3.5\n_-_ 391 days after Shattered v0.3.0\n\nv0.4.0 was Shattered's third major item category update, this time addressing weapons! I see this update as the start of a new era for Shattered's development. For the first time a major update was adding far more content than it was reworking or repurposing.\n\nThis update also restructured how weapon strength requirements scaled with upgrades. This made it much more difficult to access high tier items early by dumping upgrades into them. This was my attempt to solve some of the game's pacing issues without adding degradation.\n\nI also retooled curses to try and make them more about negative effects than negative stats. This meant the player had more flexibility when it came to trying gear out, as equipping a cursed item wasn't an almost certain game over."
      },
      {
        "title": "Equipment Overhaul!",
        "body": "_-_ 13 new weapons, 12 rebalanced weapons\n\nEquipment Balance:\n_-_ Tier 2-4 weapons do more base damage\n_-_ All weapons gain more dmg from upgrades\n_-_ Upgrades now remove enchants less often\n_-_ Upgrades reduce str requirements less\n_-_ All armors require 1 more str\n_-_ Encumbered characters can't sneak attack\n\nDroprate Changes:\n_-_ Powerful equipment less common early\n_-_ +3 and +2 equipment less common\n_-_ Equipment curses more common\n_-_ Tier 1 equipment no longer drops\n_-_ Arcane styli slightly more common\n_-_ Better item drops on floors 22-24"
      },
      {
        "title": "Curse, Enchant, & Glyph Overhaul!",
        "body": "_-_ 3 new enchants, 10 rebalanced enchants\n_-_ 8 new glyphs, 5 rebalanced glyphs\n_-_ 12 new curse effects\n\nEquipment Curses:\n_-_ Curses now give negative effects\n_-_ Curses no longer give negative levels\n_-_ Upgrades now weaken curses\n_-_ Remove curse scrolls now affect 1 item"
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "Class Balance:\n_-_ Huntress now starts with knuckleduster\n_-_ Assassin sneak bonus damage reduced\n_-_ Fixed a bug where berserker was immune when enraged\n_-_ Gladiator's clobber now inflicts vertigo, not stun\n\nEnemy Balance:\n_-_ Tengu damage increased\n_-_ Prison Guard health and DR increased\n\nMisc:\n_-_ Scrolls of upgrade no longer burn\n_-_ Potions of strength no longer freeze\n_-_ Translation updates\n_-_ Various bugfixes"
      }
    ],
    "source": "v0_4_X_Changes"
  },
  {
    "title": "v0.3.X",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v0_3_X_Changes"
  },
  {
    "title": "v0.3.5",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released May 1st, 2016\n_-_ 81 days after Shattered v0.3.4\n\nv0.3.5 introduced the second proper class rework, this time to the Warrior! I tried to shift the warrior's powers away from a raw stat increase into something more interesting, while still keeping his power easy to access for new players. Similarly to the Mage's rework, the core ideas added here are still in the game, but I've since made lots of changes to the specifics.\n\nThis was also the first time that I decided to split a major update into two smaller ones. Originally v0.4.0 was going to rework both the warrior and weapons, but part way through development I decided to split them in order to get an update out sooner. This approach was quite successful, but I ended up not properly using it again until v0.9.0!"
      },
      {
        "title": "Warrior Rework!",
        "body": "Warrior Rework:\n_-_ Starting STR down to 10, from 11\n_-_ Short sword dmg down to 1-10, from 1-12\n_-_ Short sword can no longer be reforged\n_-_ Now IDs potions of health, not STR\n_-_ Now starts with a unique seal for armor\n_-_ Seal grants shielding ontop of health\n_-_ Seal allows for one upgrade transfer"
      },
      {
        "title": "Warrior Subclass Rework!",
        "body": "Berserker Rework:\n_-_ Bonus damage now scales with lost HP, instead of a flat 50% at 50% hp\n_-_ Berserker can now endure through death for a short time, with caveats\n\nGladiator Rework:\n_-_ Combo no longer grants bonus damage\n_-_ Combo is now easier to stack\n_-_ Combo now unlocks special finisher moves"
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "Balance Tweaks:\n_-_ Spears can now reach enemies 1 tile away\n_-_ Wand of Blast Wave now pushes bosses less\n\nMisc:\n_-_ Can now examine multiple things in one tile\n_-_ Pixelated font now available for cyrillic languages\n_-_ Added Hungarian language"
      }
    ],
    "source": "v0_3_X_Changes"
  },
  {
    "title": "v0.3.4",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released February 10th, 2016\n_-_ 54 days after Shattered v0.3.3\n\nv0.3.4 made Shattered available in multiple languages! This update was a direct response to messages I kept getting from users who wanted to share the game with their friends, but couldn't due to the language barrier.\n\nTranslating the game was no small feat, Shattered has a huge amount of text that is constantly changing and growing, over 50 thousand words in total. Because of the volume of text it would have been prohibitively expensive to get the game professionally translated, and so I opted to ask for community translations instead.\n\nThe response from the community was and continues to be incredible! Even multiple years later Shattered's updates are still consistently translated into a number of languages."
      },
      {
        "title": "Translations!",
        "body": "Shattered Pixel Dungeon now supports multiple languages, thanks to a new community translation project!\n\nThe Following languages are supported at release:\n_-_ English\n_-_ Russian\n_-_ Korean\n_-_ Chinese\n_-_ Portugese\n_-_ German\n_-_ French\n_-_ Italian\n_-_ Polish\n_-_ Spanish\n\nNote that translations are not currently supported on desktop."
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "Completely redesigned the text rendering system to support none-english characters\n\nNew text system renders using either the default system font, or the original pixelated game font. None-latin languages must use system font.\n\nBalance Changes:\n_-_ Hunger now builds ~10% slower\n_-_ Sad Ghost no longer gives tier 1 loot\n_-_ Sad Ghost gives tier 4/5 loot less often\n_-_ Burning now deals less damage at low HP\n_-_ Weakness no longer discharges wands\n_-_ Rockfall traps rebalanced"
      }
    ],
    "source": "v0_3_X_Changes"
  },
  {
    "title": "v0.3.3",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released December 18th, 2015\n_-_ 44 days after Shattered v0.3.2\n\nv0.3.3 was a small bumper update that was mostly focused on getting Google Play Games functionality working.\n\nGoogle Play Games was the first online functionality ever added to Shattered. Some people were worried that this was the start of me turning Shattered into a game that would require internet. I tried to address this worry by making the functionality as optional as possible and heavily emphasizing that it was only for tiny extras like cloud sync and play games badges. Nowadays things are much more relaxed and Shattered has several internet-enabled features, but still none of them are needed to play the game itself."
      },
      {
        "title": "Google Play Games",
        "body": "Added support for Google Play Games in the Google Play version:\n\n- Badges can now sync across devices\n- Five Google Play Achievements added\n- Rankings sync will come in future\n\nShattered remains a 100% offline game if Google Play Games is not enabled"
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "Gameplay Changes:\n- Tengu's maze is now different each time\n- Items no longer auto-pickup when enemies are near\n\nFixes:\n- Fixed several bugs with prison enemies\n- Fixed some landscape window size issues\n- Fixed other minor bugs\n\nMisc:\n- Added support for reverse landscape\n- Added a small holiday treat ;)\n- Thieves now disappear when they get away"
      }
    ],
    "source": "v0_3_X_Changes"
  },
  {
    "title": "v0.3.2",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released November 4th, 2015\n_-_ 79 days after Shattered v0.3.1\n\nv0.3.2 was my second 'area rework' before I ended up shelving the idea. I stopped doing area reworks because I decided to shift my focus toward the longer-term, and so decided I wanted to make other changes before reworking more areas. Future area reworks ended up happening incrementally as I worked on larger updates instead, such as v0.6.0 and v0.8.0.\n\nv0.3.2 was also another update with a controversial change: the removal of the tome of mastery from the start of the game. Prior to this change subclasses were available from floor 1 after you unlocked them. I changed this as I wanted to make subclasses more powerful and interesting, but having them available on floor 1 limited that."
      },
      {
        "title": "Prison Rework",
        "body": "_-_ Tengu boss fight completely redone\n_-_ Corpse dust quest overhauled\n_-_ Rotberry quest overhauled\n_-_ NEW elemental embers quest\n_-_ NEW prison mob: insane prison guards!\n_-_ Thieves can escape with a stolen item\n_-_ Gnoll shaman attack speed increased"
      },
      {
        "title": "Balance Changes",
        "body": "_-_ Mastery Book now always at floor 10, even when unlocked\n_-_ Hunger damage now increases with hero level, starts lower\n\nSewers rebalance: \n_-_ Marsupial rat dmg and evasion reduced\n_-_ Gnoll scout accuracy reduced\n_-_ Sewer crabs less likely to spawn on floor 3, grant more exp\n_-_ Fly swarms rebalanced, moved to the sewers\n_-_ Great Crab HP reduced \n_-_ Goo fight rebalanced \n \nBase Class Changes: \n_-_ Mage's staff base damage increased \n_-_ Huntress now starts with 20 hp \n_-_ Huntress no longer heals more from dew \n_-_ Rogue's cloak of shadows now drains less while invisible\n \nSubclass Changes: \n_-_ Berserker now starts raging at 50% hp (up from 40%) \n_-_ Warden now heals 2 extra HP from dew \n_-_ Warlock completely overhauled"
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "_-_ Visual improvements from 1.9.1 source\n_-_ Improved golden UI for donators\n_-_ Fixed 'white line' graphical artifacts\n_-_ Floor locking now pauses all passive effects, not just hunger\n_-_ Cursed chains now only cripple, do not root\n_-_ Warping trap rebalanced, much less harsh\n_-_ Various other bugfixes"
      }
    ],
    "source": "v0_3_X_Changes"
  },
  {
    "title": "v0.3.1",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released August 17th, 2015\n_-_ 83 days after Shattered v0.3.0\n\nv0.3.1 is the first update that I ended up regretting. While almost all of the content in these earlier updates has been revisited in some way, the trap changes were arguably detrimental to the game at the time they were implemented.\n\nI was too obsessed with quantity over quality, and so I ended up adding lots of frustrating traps in the mid and lategame. I only ended up fixing this years later, primarily with the trap changes in v0.6.2 and v0.8.0. Incrementally adding well-designed traps over time would have been a much better approach.\n\nStill, v0.3.1 wasn't all bad. Traps in the earlygame were improved, and it also introduced some very important interface changes such as four quickslots, expanded game settings, and quickslot autotargeting. This was also the first update that had a beta release, something that I've done for every update since."
      },
      {
        "title": "Trap Overhaul",
        "body": "_-_ Over 20 new traps + tweaks to existing ones\n_-_ Trap visuals overhauled\n_-_ Traps now get trickier deeper in the dungeon\n_-_ Trap room reworked to make use of new traps"
      },
      {
        "title": "Interface Improvements",
        "body": "_-_ Adjusted display scaling\n_-_ Search and Examine merged into one button (double tap to search)\n_-_ New max of 4 Quickslots!\n_-_ Multiple toolbar modes for large display and landscape users\n_-_ Ability to flip toolbar and indicators (left-handed mode)\n_-_ Better settings menu\n_-_ Graphics settings are now accessible ingame\n_-_ More consistent text rendering\n_-_ Recent changes can now be viewed from the title screen\n_-_ Added a health bar for bosses"
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "Balance changes:\n_-_ Ethereal chains now gain less charge the more charges they have\n_-_ Staff of regrowth grants more herbal healing\n_-_ Monks now disarm less randomly, but not less frequently\n_-_ Invisibility potion effect now lasts for 20 turns, up from 15\n\nQOL improvements:\n_-_ Quickslots now autotarget enemies\n_-_ Resting now works while hungry & at max HP\n_-_ Dew drops no longer collect when at full health with no dew vial\n_-_ Items now stay visible in the fog of war\n_-_ Added a visual hint to weak floor rooms\n_-_ Many bugfixes"
      }
    ],
    "source": "v0_3_X_Changes"
  },
  {
    "title": "v0.3.0",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released May 26th, 2015\n_-_ 92 days after Shattered v0.2.4\n_-_ 253 days after Shattered v0.2.0\n\nv0.3.0 was Shattered's second major item category rework, and Shattered's first real class rework!\n\nThis class rework also included changes to the Mage's subclasses. While other aspects of the Mage have changed a bunch since the rework, the core idea of each subclass and his staff have persisted. While this may seem similar to the Rogue changes in v0.2.0, the mage never required a second full rework.\n\nAround this time I was also starting to include substantial smaller tweaks in each update. Nowadays every update includes a large amount of smaller changes, but back in these earlier days this was a newer development."
      },
      {
        "title": "Mage Rework!",
        "body": "_-_ No longer starts with knuckledusters or a wand\n_-_ Can no longer equip wands\n_-_ Now starts with a unique mages staff, empowered with magic missile to start.\n\n_-_ Battlemage reworked, staff now deals bonus effects when used as a melee weapon.\n\n_-_ Warlock reworked, gains more health and fullness from gaining exp, but food no longer restores hunger."
      },
      {
        "title": "Wand Rework!",
        "body": "Removed Wands:\nFlock, Blink, Teleportation, Avalanche\n\nReworked Wands:\nMagic Missile, Lightning, Disintegration,\nFireblast (was Firebolt), Venom (was Poison),\nFrost (was Slowing), Corruption (was Amok),\nBlast Wave (was Telekinesis), Regrowth\n\nNew Wands:\nPrismatic Light, Transfusion\n\n_-_ Wand types are now known by default.\n_-_ Wands now each have unique sprites.\n_-_ Wands now cap at 10 charges instead of 9\n_-_ Wands now recharge faster the more charges are missing.\n_-_ Self-targeting with wands is no longer possible.\n_-_ Wand recharge effects now give charge over time.\n_-_ Wands can now be cursed!"
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "New Artifacts:\n_-_ Ethereal Chains (replaces wand of blink)\n_-_ Lloyd's Beacon (replaces wand of teleportation)\n\nMisc. Balance Changes:\n_-_ Blessed Ankhs now revive at 1/4hp, but also grant initiative.\n_-_ Alchemist's Toolkit removed (will be reworked)\n_-_ Ring of Magic removed (will be reworked)\n_-_ Chalice of blood nerfed, now regens less hp at high levels.\n_-_ Cape of Thorns buffed, now absorbs all damage, but only deflects adjacent attacks.\n_-_ Sandals of nature adjusted, now give more seeds, less dew.\n_-_ Hunger no longer increases while fighting bosses.\n_-_ Floor 1 now spawns 10 rats, exactly enough to level up.\n_-_ Scrolls of recharging and mirror image now more common.\n_-_ Mimics are now less common, stronger, & give better loot.\n\nUI tweaks:\n_-_ New app icon!\n_-_ Shading added to main game interface\n_-_ Buffs now have descriptions, tap their icons!\n_-_ Visual indicator added for surprising enemies"
      }
    ],
    "source": "v0_3_X_Changes"
  },
  {
    "title": "v0.2.X",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v0_2_X_Changes"
  },
  {
    "title": " ",
    "major": false,
    "text": "",
    "buttons": [],
    "source": "v0_2_X_Changes"
  },
  {
    "title": "v0.2.4",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released February 23rd, 2015\n_-_ 48 days after Shattered v0.2.3\n\nv0.2.4 was a very important update, even if it was mainly porting another update from Pixel Dungeon's source code. This is because the v1.7.5 source included a change that was quite controversial: Degradation.\n\nIn Pixel Dungeon (after v1.7.5) upgraded gear degrades as it is used, and this degradation is usually reset by upgrading an item further. The goal of this change was to discourage hoarding upgrades and dumping them on a single weapon, but (especially in v.1.7.5) many players felt that degradation ruined the fun of the game.\n\nAfter a lot of consideration, I decided to not implement degradation into Shattered. Instead I started planning other changes to solve this problem without restricting gameplay quite as much. Those changes would eventually show up in updates like v0.4.0 and v0.8.0."
      },
      {
        "title": "Pixel Dungeon v1.7.5",
        "body": "v1.7.3 - v1.7.5 Source Implemented, with exceptions:\n_-_ Degredation not implemented.\n\n_-_ Badge syncing not implemented.\n\n_-_ Scroll of Weapon Upgrade renamed to Magical Infusion, works on armor.\n\n_-_ Scroll of Enchantment not implemented, Arcane stylus has not been removed.\n\n_-_ Honey pots now shatter in a new item: shattered honeypot. A bee will defend its shattered pot to the death against anything that gets near.\n\n_-_ Bombs have been reworked/nerfed: they explode after a delay, no longer stun, deal more damage at the center of the blast, affect the world (destroy items, blow up other bombs)."
      },
      {
        "title": "New Content",
        "body": "_-_ The huntress has been buffed: starts with Potion of Mind Vision identified, now benefits from strength on melee attacks, and has a chance to reclaim a single used ranged weapon from each defeated enemy.\n\n_-_ A new container: The Potion Bandolier! Potions can now shatter from frost, but the bandolier can protect them.\n\n_-_ Shops now stock a much greater variety of items, some item prices have been rebalanced.\n\n_-_ Added Merchant's Beacon.\n\n_-_ Added initials for IDed scrolls/potions."
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "_-_ Going down stairs no longer increases hunger, going up still does.\n\n_-_ Many, many bugfixes.\n_-_ Some UI improvements.\n_-_ Ingame audio quality improved.\n_-_ Unstable spellbook buffed.\n_-_ Psionic blasts deal less self-damage.\n_-_ Potions of liquid flame affect a 3x3 grid."
      }
    ],
    "source": "v0_2_X_Changes"
  },
  {
    "title": "v0.2.3",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released January 6th, 2015\n_-_ 64 days after Shattered v0.2.2\n\nv0.2.3 was another update made of many small improvements. The most significant game content in this update was major additions and refinements to artifacts, including preventing duplicates.\n\nThis was also the first update where I started really trying to focus on game stability and code quality. In v0.2.3 I made some big changes to the internal code of the game's save system, which fixed lots of cases where the game would fail to save and load properly.\n\nLastly, v0.2.3 brought the addition of the game's supporter system! While monetization isn't as exciting as new game content, the supporter system is the primary reason why I've been able to work on the game for so long."
      },
      {
        "title": "Artifact Changes",
        "body": "Added 4 new artifacts:\n_-_ Alchemist's Toolkit\n_-_ Unstable Spellbook\n_-_ Timekeeper's Hourglass\n_-_ Dried Rose\n\n_-_ Artifacts are now unique over each run\n_-_ Artifacts can now be cursed!\n_-_ Cloak of Shadows is now exclusive to the rogue\n_-_ Smaller Balance Changes and QOL improvements to almost every artifact"
      },
      {
        "title": "Balance Changes",
        "body": "_-_ Health potion farming has been nerfed from all sources\n_-_ Freerunner now moves at very high speeds when invisible\n_-_ Ring of Force buffed significantly\n_-_ Ring of Evasion reworked again\n_-_ Improved the effects of some blandfruit types\n_-_ Using throwing weapons now cancels stealth"
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "_-_ Implemented a donation system in the Google Play version of Shattered\n\n_-_ Significantly increased the stability of the save system\n\n_-_ Increased the number of visible rankings to 11 from 6\n\n_-_ Improved how the player is interrupted by harmful events"
      }
    ],
    "source": "v0_2_X_Changes"
  },
  {
    "title": "v0.2.2",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released November 3rd, 2014\n_-_ 21 days after Shattered v0.2.1\n\nv0.2.2 was Shattered's first update that didn't have a specific focus. Instead this update was focused on making a bunch of little improvements.\n\nThe largest change was the integration of Pixel Dungeon's source code from v1.7.2, which included synchronous movement! It's something we take for granted now, but before this change every on-screen character had to move one at a time. This slowed the pace of the game to a crawl whenever enemies were on screen.\n\nHeroes remains also received big changes this update. In Pixel Dungeon you could use remains to consistently pass highly upgraded armor from one run to the next. I felt this violated the roguelike nature of the game, and so I nerfed remains to prevent this."
      },
      {
        "title": "Pixel Dungeon v1.7.2",
        "body": "Implemented directly from v1.7.2:\n_-_ Synchronous Movement\n_-_ Challenges\n_-_ UI improvements\n_-_ Vertigo debuff\n\nImplement with changes:\n_-_ Weightstone: Increases either speed or damage, at the cost of the other, instead of increasing either speed or accuracy.\n\nNot Implemented:\n_-_ Key ring and unstackable keys\n_-_ Blindweed has not been removed"
      },
      {
        "title": "New Plants",
        "body": "Added two new plants:\n_-_ Stormvine, which brews into levitation\n_-_ Dreamfoil, which brews into purity\n\n_-_ Potion of levitation can now be thrown to make a cloud of confusion gas\n\n_-_ Removed gas collision logic, gasses can now stack without limitation."
      },
      {
        "title": "Heroes Remains",
        "body": "Heroes remains have been significantly adjusted to prevent strategies that exploit them, but also to increase their average loot.\n\nRemains have additional limitations:\n_-_ Heros will no longer drop remains if they have obtained the amulet of yendor, or die 5 or more floors above the deepest floor they have reached\n_-_ Class exclusive items can no longer appear in remains\n_-_ Items found in remains are now more harshly level-capped\n_-_ Remains are not dropped, and cannot be found, when challenges are enabled.\n\nHowever:\n_-_ Remains can now contain useful items from the inventory, not just equipped items.\n_-_ Remains are now less likely to contain gold."
      }
    ],
    "source": "v0_2_X_Changes"
  },
  {
    "title": "v0.2.1",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released October 13th, 2014\n_-_ 28 days after Shattered v0.2.0\n\nv0.2.1 was the first in a short lived series of 'region overhaul' updates. Thanks to releasing on Google Play, Shattered was getting a huge influx of new players, and I wanted to make some changes that they would appreciate. The three new minibosses and Goo changes were all made to try and help new players get used to the game.\n\nThis update also continued v0.2.0's trend of expanding Shattered's scope. I was no longer just planning to change items, but was now making additions and reworks to regions of the dungeon as well!"
      },
      {
        "title": "New Sewer Quests",
        "body": "_-_ Removed the dried rose quest (the rose will return...)\n\n_-_ Tweaked the mechanics of the fetid rat quest\n\n_-_ Added a gnoll trickster quest\n\n_-_ Added a great crab quest"
      },
      {
        "title": "Goo Changes",
        "body": "Goo's animations have been overhauled, including a particle effect for the area of its pumped up attack.\n\nGoo's arena has been updated to give more room to maneuver, and to be more variable."
      },
      {
        "title": "Story & Signpost Changes",
        "body": "Most text in the sewers has been overhauled, including descriptions, quest dialogues, signposts, and story scrolls"
      }
    ],
    "source": "v0_2_X_Changes"
  },
  {
    "title": "v0.2.0",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released September 15th, 2014\n_-_ 31 days after Shattered v0.1.1\n_-_ 41 days after Shattered v0.1.0\n\nv0.2.0 was the first version of Shattered to release on Google Play! I had originally wanted to wait longer, but I was getting flooded with messages about it.\n\nArtifacts came from realizing it would be very difficult to make some rings worth upgrading by just buffing them. Instead, I decided to put their mechanics  on a new class of item that didn't need upgrades. Artifacts ended up becoming Shattered's first flagship feature!\n\nI feel like this was the start of a new era for Shattered's development, as updates become about making much more significant changes to content than just balance adjustments.\n\nGiving the Cloak of Shadows to the Rogue was also my first attempt at a class rework. It was a much more simple change than later reworks, and I ended up revisiting the Rogue in v0.6.2."
      },
      {
        "title": "Artifacts!",
        "body": "Added artifacts to the game!\n\nArtifacts are unique items which offer new gameplay opportunities and grow stronger through unique means.\n\nRemoved 7 Rings... And Replaced them with 7 Artifacts!\n_-_ Ring of Shadows becomes Cloak of Shadows\n_-_ Ring of Satiety becomes Horn of Plenty\n_-_ Ring of Mending becomes Chalice of Blood\n_-_ Ring of Thorns becomes Cape of Thorns\n_-_ Ring of Haggler becomes Master Thieves' Armband\n_-_ Ring of Naturalism becomes Sandals of Nature"
      },
      {
        "title": "New Rings!",
        "body": "To replace the lost rings, 6 new rings have been added:\n_-_ Ring of Force\n_-_ Ring of Furor\n_-_ Ring of Might\n_-_ Ring of Tenacity\n_-_ Ring of Sharpshooting\n_-_ Ring of Wealth\n\nThe 5 remaining rings have also been tweaked or reworked entirely:\n_-_ Ring of Accuracy\n_-_ Ring of Elements\n_-_ Ring of Evasion\n_-_ Ring of Haste\n_-_ Ring of Magic (formerly Power)"
      },
      {
        "title": "{{scenes.changesscene.misc}}",
        "body": "-Nerfed farming health potions from fly swarms.\n\n-Buffed crazed bandit and his drops.\n\n-Made Blandfruit more common.\n\n-Nerfed Assassin bonus damage slightly, to balance with him having an artifact now.\n\n-Added a welcome page!"
      }
    ],
    "source": "v0_2_X_Changes"
  },
  {
    "title": "v0.1.X",
    "major": true,
    "text": "",
    "buttons": [],
    "source": "v0_1_X_Changes"
  },
  {
    "title": "v0.1.1",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released August 15th, 2014\n_-_ 10 days after Shattered v0.1.0\n\nv0.1.1 was the first update that added new content! I added new ankh functionality and a new type of food based on suggestions and feedback from v0.1.0.\n\nThis update also included Shattered's first contentious change: I removed the automatic revival feature from the dew vial. This led to many accidental deaths for players who were used to the automatic revive from Pixel Dungeon. I kept receiving complaints about it years later!\n\nThese early updates were much smaller and less polished compared to more modern ones, which meant I released them much faster. I eventually shifted towards slower updates with more size and quality."
      },
      {
        "title": "Blandfruit",
        "body": "Players who chance upon gardens or who get lucky while trampling grass may come across a new plant: the _Blandfruit._\n\nAs the name implies, the fruit from this plant is pretty unexceptional, and will barely do anything for you on its own. Perhaps there is some way to prepare the fruit with another ingredient..."
      },
      {
        "title": "Revival Item Changes",
        "body": "When the Dew Vial was initially added to Pixel Dungeon, its essentially free revive made ankhs pretty useless by comparison. To fix this, both items have been adjusted to combine to create a more powerful revive.\n\nDew Vial nerfed:\n_-_ Still grants a full heal at full charge, but grants less healing at partial charge.\n_-_ No longer revives the player if they die.\n\nAnkh buffed:\n_-_ Can now be blessed with a full dew vial, to gain the vial's old revive effect."
      },
      {
        "title": "Misc Item Changes",
        "body": "Sungrass buffed:\n_-_ Heal scaling now scales with max hp.\n\nScroll of Psionic Blast rebalanced:\n_-_ Now deals less self damage, and damage is more consistent.\n_-_ Duration of self stun/blind effect increased.\n\nScroll of lullaby reworked:\n_-_ No longer instantly sleeps enemies, now afflicts them with drowsy, which turns into magical sleep.\n_-_ Magically slept enemies will only wake up when attacked.\n_-_ Hero is also affected, and will be healed by magical sleep."
      }
    ],
    "source": "v0_1_X_Changes"
  },
  {
    "title": "v0.1.0",
    "major": false,
    "text": "",
    "buttons": [
      {
        "title": "Developer Commentary",
        "body": "_-_ Released August 5th, 2014\n_-_ 9 days after Pixel Dungeon source release\n_-_ 69 days after Pixel Dungeon v1.7.1\n\nv0.1.0 and v0.1.1 were extremely early Shattered updates that were only distributed via the Pixel Dungeon Subreddit. At this stage of development Shattered was basically the same game as Pixel Dungeon v1.7.1.\n\nI started playing Pixel Dungeon in mid 2013. I loved the game but was frustrated with the balance of some items. When Pixel Dungeon went open source I decided to make Shattered as a balance modification. I called it Shattered as 'Shattered Pixel' was an old trade name I had, and the mod was going to 'shatter' Pixel Dungeon's balance.\n\nAt the time I didn't have any plans to add new content, I thought I was just going to spend a couple months rebalancing the game and that was it!"
      },
      {
        "title": "Seed Changes",
        "body": "_-_ Blindweed buffed, now cripples as well as blinds.\n\n_-_ Sungrass nerfed, heal scales up over time, total heal reduced by combat.\n\n_-_ Earthroot nerfed, damage absorb down to 50% from 100%, total shield unchanged.\n\n_-_ Icecap buffed, freeze effect is now much stronger in water."
      },
      {
        "title": "Potion Changes",
        "body": "_-_ Potion of Purity buffed, immunity duration increased to 10 turns from 5, clear effect radius increased.\n\n_-_ Potion of Frost buffed, freeze effect is now much stronger in water."
      },
      {
        "title": "Scroll Changes",
        "body": "_-_ Scroll of Psionic blast reworked, now rarer and much stronger, but deals damage to the hero.\n\n_-_ Scroll of Challenge renamed to Scroll of Rage, now amoks nearby enemies."
      }
    ],
    "source": "v0_1_X_Changes"
  },
  {
    "title": "Pixel Dungeon",
    "major": true,
    "text": "",
    "buttons": [
      {
        "title": "v1.9.X & v1.8.X",
        "body": "_Developer Commentary:_\nShattered Pixel Dungeon is based on the open source code of Pixel Dungeon, which was developed by Watabou from 2012 to 2015.\n\nThis section contain's Watabou's original release notes (with minor edits) for every numbered update to the original Pixel Dungeon.\n\nNote that the timelines for Pixel Dungeon and Shattered Pixel Dungeon overlap a bit during 2014-2016:\n**-** v0.1.0 was based on PD v1.7.1\n**-** v0.2.2 added most changes from PD v1.7.2\n**-** v0.2.4 added some changes up to PD v1.7.5\n**-** v0.3.2 added a few changes up to PD v1.9.1\n**-** v0.4.3 added a few changes from PD v1.9.2"
      },
      {
        "title": "v1.7.X",
        "body": "**v1.7.5:** (January 22nd, 2015)\n**-** Added: New monster type\n**-** Added: New sounds\n**-** Added: Durability indicators in the inventory window\n**-** Changed: Scrolls of Enchantment replace Arcane Styli\n**-** Changed: Using a fully charged wand as a melee weapon precipitates degradation\n**-** Changed: Both quickslot items are displayed in the Ranking window\n**-** Fixed: Several bugs and typos\n\nI'm going to publish the source code of this version by the end of the week (skipping 1.7.3 and 1.7.4). "
      },
      {
        "title": "v1.6.X",
        "body": "**v1.6.4:** (March 5th, 2014)\n**-** Added: Ring of Power (replaces Ring of Energy)\n**-** Added: Ring of Elements (replaces Rings of Cleansing and Resistance)\n**-** Added: Ring of Herbalism\n**-** Added: Wand holster\n**-** Added: Alternative Imp quest\n**-** Added: Level feelings\n**-** Added: New sounds\n**-** Added: Bright mode\n**-** Added: Numerous UI improvements\n**-** Changed: Boomerang can be enchanted\n**-** Changed: Frost damages fire elementals\n**-** Changed: Only seeds can be placed into an alchemy pot\n**-** Fixed: Lots of bugs\n\n...and more "
      },
      {
        "title": "v0.5.X",
        "body": "**v0.5.4:** (October 24th, 2013)\nPixel Dungeon 0.5.4 released! The focus of this update was mainly on visual aspect of the game, I tried to make it a little more animated. But there are also some new features in a sense of gameplay. For example, now you can find remains of your previous hero, perhaps even with some of his equipment.\n\n**-** Added: Animated level features\n**-** Added: New wands visual effects\n**-** Added: New visual effects for gases, fire etc.\n**-** Added: Skeletal remains\n**-** Added: More variance in rooms decoration\n**-** Added: New sounds\n**-** Added: New badges\n**-** Changed: All wands get identified after the first use\n**-** Changed: Potion of Purity is renamed to Potion of Purification and now it can be drunk\n**-** Changed: Toxic gas displaces paralytic gas\n**-** Fixed: A whole lot of bugs\n\nand more... "
      },
      {
        "title": "v0.4.X",
        "body": "**v0.4.5:** (July 4th, 2013)\nThis is another small update, hopefully it will be the last one before the next content update (0.5). Here is the list of changes from Google Play:\n\n**-** Added: New type of items - seeds\n**-** Added: Wand of Disintegration\n**-** Added: New badges\n**-** Added: New sounds\n**-** Changed: Ring of Haggler and Ring of Thorns are not need for unlocking “all rings\" badge\n**-** Changed: Wands can’t have more than 9 charges now\n**-** Changed: The chance of looting a Ring of Thorns is increased\n**-** Fixed: Several bugs fixed (incl. critical ones)"
      },
      {
        "title": "v0.3.X",
        "body": "**v0.3.5:** (April 16th, 2013)\n(Note from Evan: I'm pretty sure this was the first version I played!)\n\nPixel Dungeon 0.3.5 released! Here is the list of changes:\n\n**-** Added: In-game music by Cube Code\n**-** Added: Rankings (high scores)\n**-** Added: New enchantment - Wild weapon\n**-** Added: New sounds\n**-** Changed: All classes were tweaked a little\n**-** Changed: All bosses now resist to toxic gas and grim enchantment\n**-** Changed: Some special rooms were tweked a little\n**-** Fixed: Several major and minor bugs were fixed\n\n...and more. "
      },
      {
        "title": "v0.2.X",
        "body": "**v0.2.4:** (February 5th, 2013)\nPixel Dungeon 0.2.4 released. This update is dedicated to UI improvements. Here is the list of changes from Google Play:\n\n**-** Added: Confirmation dialog is displayed when trying to drink an identified harmful potion\n**-** Added: Orientation switcher on the main screen for devices with a large enough screen\n**-** Added: Loot indicator is displayed when there is an item on the ground at the current location of player\n**-** Added: Quickslot auto-targeting\n**-** Changed: \"Monsters from the depth\" tend to be less powerful\n**-** Changed: Well of Light removes curse from equipped items\n**-** Fixed: Several bugs incl. severe ones\n\nand more...\n\nIf everything will be ok, then the next update will contain a bunch of new levels with new monsters"
      },
      {
        "title": "v0.1.X",
        "body": "**v0.1.4:** (December 19th, 2012)\nPixel Dungeon 0.1.4 released:\n\n**-** Pinch to zoom\n**-** Current zoom level is saved every time you change it\n**-** Map panning is less sensitive now (it should be easier to click the map)\n**-** Tap-to-move action is interrupted when hero is hit by a monster\n**-** The bug that could cause lighting glitches on some HTC devices is fixed (hopefully)\n**-** A couple of minor bugs is fixed"
      }
    ],
    "source": "Pixel_Dungeon_Changes"
  }
]
