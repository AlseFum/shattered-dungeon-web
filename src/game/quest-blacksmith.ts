/*
 * Shattered Dungeon Web — Blacksmith quest (Caves 12–14).
 *
 * Derived from the pinned upstream commit:
 *   actors/mobs/npcs/Blacksmith.java
 *     (Blacksmith.interact/act/defenseSkill/damage/add/reset and the static
 *      Blacksmith.Quest: reset, storeInBundle/restoreFromBundle, spawn,
 *      generateRewards, complete, rewardsAvailable)
 *   windows/WndBlacksmith.java
 *     (WndBlacksmith menu + pickaxe/reforge/harden/upgrade/smith/cashout,
 *      WndReforge item pairing, HardenSelector, UpgradeSelector, WndSmith
 *      reward buttons and RewardWindow confirm/cancel)
 *   levels/CavesLevel.java (initRooms -> Blacksmith.Quest.spawn)
 *   levels/MiningLevel.java (activateTransition: exit warning + Quest.complete)
 *   levels/rooms/quest/BlacksmithRoom.java
 *   items/quest/Pickaxe.java, items/quest/DarkGold.java
 *   items/Generator.java (randomWeapon/randomMissile/randomArmor, undoDrop)
 *   items/weapon/Weapon.java (Enchantment.random), items/armor/Armor.java
 *     (Glyph.random), items/weapon/Weapon.upgrade/Armor.upgrade/Wand.upgrade,
 *     Ring.upgrade, MissileWeapon.upgrade
 *   items/trinkets/ParchmentScrap.java (enchant chance multiplier)
 *
 * Scope and deviations
 * --------------------
 * The MiningLevel branch floor (MineEntrance / MineGiantRoom / MineSecretRoom,
 * CrystalSpire / GnollGeomancer, the branch-exit staircase) is not ported in
 * this batch. To keep the quest playable and faithful in its own rules:
 *   - the room's branch exit is generated as an unusable branch transition and
 *     recorded as a gap (see BLACKSMITH_STATIC_GAPS);
 *   - `Hero.actMine`'s WALL_DECO gold branch is executed on Caves 11–14 while
 *     the quest is active (the engine exposes it as `mine`), because regular
 *     Caves already generate WALL_DECO veins;
 *   - `Blacksmith.Quest.complete()` (upstream called at the MiningLevel branch
 *     entrance, using the exact `exit_warn_*` dialog) is instead triggered by
 *     handing the DarkGold to the blacksmith, with the same upstream warning
 *     text and the same favor arithmetic.
 * Everything else (once-per-run spawning, the 1/3..1/1 depth chance, the
 * type roll, favor costs, reforge/harden/upgrade/smith/cashout, reward rolls,
 * save fields) follows upstream.
 *
 * The module is pure rules: no engine, generation, DOM or canvas imports.
 * Item creation and the real ItemGenerator are injected.
 */

import type { ItemLocation, ItemState, JsonObject } from './contracts'
import type { GeneratorGap, GeneratorItemResult, GeneratorRandom } from './item-generator'
import {
	ENCHANTMENT_AFFIX_POOL,
	GLYPH_AFFIX_POOL,
	parchmentScrapMultipliers,
	type EquipmentAffixDefinition,
	type EquipmentAffixPool,
	type EquipmentAffixTier,
} from './item-generator-equipment'

/* -------------------------------------------------------------------------- */
/* Depth gating and type                                                     */
/* -------------------------------------------------------------------------- */

export const BLACKSMITH_QUEST_SCHEMA = 'shattered-dungeon-web/quest-blacksmith' as const
export const BLACKSMITH_QUEST_VERSION = 1 as const

/** `Blacksmith.Quest.CRYSTAL` / `GNOLL`. FUNGI exists upstream but is never rolled. */
export const BLACKSMITH_QUEST_TYPES = Object.freeze([1, 2] as const)
export type BlacksmithQuestType = (typeof BLACKSMITH_QUEST_TYPES)[number]

export const BLACKSMITH_QUEST_CRYSTAL = 1 as const
export const BLACKSMITH_QUEST_GNOLL = 2 as const
/** Upstream constant only; `Random.IntRange(1, 2)` can never select it. */
export const BLACKSMITH_QUEST_FUNGI = 3 as const

/**
 * `Blacksmith.Quest.spawn` is only called by CavesLevel.initRooms. Dungeon.java
 * instantiates CavesLevel for depths 11–14, but the spawn condition is
 * `Dungeon.depth > 11`, so depth 11 never rolls and 12–14 do.
 */
export const BLACKSMITH_QUEST_SPAWN_DEPTHS = Object.freeze([12, 13, 14] as const)

export function isBlacksmithQuestSpawnDepth(depth: number): boolean {
	return depth === 12 || depth === 13 || depth === 14
}

/** `Dungeon.depth > 11 && Random.Int(15 - Dungeon.depth) == 0`. */
export function blacksmithQuestSpawnProbability(depth: number): number {
	if (!Number.isSafeInteger(depth) || !isBlacksmithQuestSpawnDepth(depth)) return 0
	return 1 / (15 - depth)
}

/** `dungeon.depth > 11` without the chapter check (generation uses this). */
export function blacksmithQuestRollsOnDepth(depth: number): boolean {
	return depth > 11 && depth <= 14
}

export function blacksmithQuestTypeForRoll(roll: number): BlacksmithQuestType {
	if (roll !== 0 && roll !== 1) {
		throw new RangeError(`Blacksmith quest type roll must be 0..1, received ${roll}`)
	}
	return (roll + 1) as BlacksmithQuestType
}

/* -------------------------------------------------------------------------- */
/* Room descriptor                                                           */
/* -------------------------------------------------------------------------- */

export const BLACKSMITH_ROOM_SPEC = Object.freeze({
	upstreamClass: 'BlacksmithRoom' as const,
	suggestedRoomId: 'room:blacksmith',
	minWidth: 8,
	maxWidth: 10,
	minHeight: 8,
	maxHeight: 10,
	npcOffset: Object.freeze({ x: 3, y: 3 }),
	pedestalOffset: Object.freeze({ right: 3, bottom: 3 }),
	pedestalCount: 2,
	branch: 1,
	layoutNotes: Object.freeze([
		'WALL perimeter, EMPTY inset 1, EMPTY_SP inset 2; REGION_DECO_ALT row at top+1.',
		'Doors are REGULAR; the room cannot connect to an exit room.',
		'Blacksmith is placed at (left+3, top+3); the 3 cells above/right are CUSTOM_DECO/CUSTOM_DECO_WTR.',
		'Two Generator.random(oneOf(ARMOR, WEAPON, MISSILE)) items are placed on PEDESTAL cells.',
		'A BRANCH_EXIT transition is written at (left+1 or right-1, top+1) with Terrain.EXIT.',
		'canPlaceCharacter=false, canPlaceItem only on EMPTY, no grass/trap/water, canMerge=false.',
	]),
})

/* -------------------------------------------------------------------------- */
/* Costs                                                                     */
/* -------------------------------------------------------------------------- */

export const BLACKSMITH_SMITH_COST = 2000
export const BLACKSMITH_PICKAXE_BASE_COST = 250

export function blacksmithPickaxeCost(freePickaxe: boolean): number {
	return freePickaxe ? 0 : BLACKSMITH_PICKAXE_BASE_COST
}

export function blacksmithReforgeCost(reforges: number): number {
	return 500 + 1000 * reforges
}

export function blacksmithHardenCost(hardens: number): number {
	return 500 + 1000 * hardens
}

export function blacksmithUpgradeCost(upgrades: number): number {
	return 1000 + 1000 * upgrades
}

/* -------------------------------------------------------------------------- */
/* Dialogue                                                                  */
/* -------------------------------------------------------------------------- */

const BLACKSMITH_NAME_KEY = 'actors.mobs.npcs.blacksmith.name'
const BLACKSMITH_NAME = '巨魔铁匠'

const BLACKSMITH_MESSAGES = Object.freeze({
	introWarriorKey: 'actors.mobs.npcs.blacksmith.intro_quest_warrior',
	introWarrior: '嘿，人类！你看起来挺能打的。',
	introMageKey: 'actors.mobs.npcs.blacksmith.intro_quest_mage',
	introMage: '嘿，人类！你看起来挺聪明的。',
	introRogueKey: 'actors.mobs.npcs.blacksmith.intro_quest_rogue',
	introRogue: '嘿，人类！你看起来挺机灵的。',
	introHuntressKey: 'actors.mobs.npcs.blacksmith.intro_quest_huntress',
	introHuntress: '嘿，人类！你看起来挺敏捷的。',
	introDuelistKey: 'actors.mobs.npcs.blacksmith.intro_quest_duelist',
	introDuelist: '嘿，人类！你看起来挺勇敢的。',
	introClericKey: 'actors.mobs.npcs.blacksmith.intro_quest_cleric',
	introCleric: '嘿，人类！你看起来挺有来头的。',
	introStartKey: 'actors.mobs.npcs.blacksmith.intro_quest_start',
	introStart:
		'想找点事做，是吧？行，我这正好有个活儿。我把作坊盖在一座老矿上了，就在那个梯子下面。拿着这把镐子，帮我挖点_暗金矿石_回来，_四十块_就够用了。下面的岩层软得很，_你费点劲就能把墙挖穿。_\n\n什么，你问我拿什么付你钱？你个贪心鬼……\n\n行行行，我可以帮你打打铁。你运气不错，这附近就我一个铁匠。',
	introCrystalKey: 'actors.mobs.npcs.blacksmith.intro_quest_crystal',
	introCrystal:
		'不过小心点，这矿对你这样的小身板来说挺危险的。它废弃好一阵子了，里面长了不少水晶。那些玩意儿亮是亮，但太脆了，不值钱，还有魔法玩意儿护着它们。它们挺强的，_挖矿的时候悠着点_，别把它们的注意力招过来。\n\n矿里还有个_巨型水晶_。那家伙硬得多，你要真动手砸它，就得做好打一架的准备。不过我敢打赌，砸碎它能让所有水晶的生长慢下来，所以你要是能办成，我多付点。',
	introGnollKey: 'actors.mobs.npcs.blacksmith.intro_quest_gnoll',
	introGnoll:
		'不过小心点，这矿对你这样的小身板来说挺危险的。有些豺狼也想要这些金子，现在正把矿里搅得一团糟。那帮蠢货乱挖一气，弄得到处都是塌方和碎石。你得挖穿那些地方，所以_留意最近被翻动过的岩石_。\n\n我觉得大部分麻烦都是其中一只豺狼搞出来的，大概是个_地卜师萨满_之类的。你要是能找到并干掉它，我多付点，不过它肯定不会束手就擒。',
	reminderKey: 'actors.mobs.npcs.blacksmith.reminder',
	reminder: '你还在浪费我时间？矿洞口就在那边。',
	reminderCrystalKey: 'actors.mobs.npcs.blacksmith.reminder_crystal',
	reminderCrystal: '尽量多给我带点金子回来，顺便试试把那块大水晶砸了。',
	reminderGnollKey: 'actors.mobs.npcs.blacksmith.reminder_gnoll',
	reminderGnoll: '尽量多给我带点金子回来，顺便试试把那只豺狼地卜师干掉。',
	getLostKey: 'actors.mobs.npcs.blacksmith.get_lost',
	getLost: '我忙着呢，滚一边去！',
	lostPickKey: 'actors.mobs.npcs.blacksmith.lost_pick',
	lostPick: '你逗我呢？我的镐子哪去了？！',
	entranceBlockedKey: 'actors.mobs.npcs.blacksmith.entrance_blocked',
	entranceBlocked: '下去的路被堵住了。',
	questStartPromptKey: 'actors.mobs.npcs.blacksmith.quest_start_prompt',
	questStartPrompt: '准备好下去了？确保你身上有地方放金子。\n\n_我只让你下去这一趟！_',
	enterYesKey: 'actors.mobs.npcs.blacksmith.enter_yes',
	enterYes: '我准备好了',
	enterNoKey: 'actors.mobs.npcs.blacksmith.enter_no',
	enterNo: '还没',
	exitWarnNoneKey: 'actors.mobs.npcs.blacksmith.exit_warn_none',
	exitWarnNone:
		'这就完事了？你压根没挖到多少金子！你至少能弄到_四十块_。\n\n_记住，你一上来我就不让你再下去了。_',
	exitWarnLowKey: 'actors.mobs.npcs.blacksmith.exit_warn_low',
	exitWarnLow:
		'这就完事了？看起来你带的金子不多。你至少能弄到_四十块_。\n\n_记住，你一上来我就不让你再下去了。_',
	exitWarnMedKey: 'actors.mobs.npcs.blacksmith.exit_warn_med',
	exitWarnMed:
		'挖完了？你至少挖到了一些金子，不过矿里肯定还有更多。你至少能弄到_四十块_。\n\n_记住，你一上来我就不让你再下去了。_',
	exitWarnHighKey: 'actors.mobs.npcs.blacksmith.exit_warn_high',
	exitWarnHigh:
		'挖完了？看起来你挖到的金子不错，不过我还想再多要点。你至少能弄到_四十块_。\n\n_记住，你一上来我就不让你再下去了。_',
	exitWarnFullKey: 'actors.mobs.npcs.blacksmith.exit_warn_full',
	exitWarnFull:
		'挖完了？你挖到的金子不少，不过确认一下你没把装备落在下面。\n\n_记住，你一上来我就不让你再下去了。_',
	exitWarnCrystalKey: 'actors.mobs.npcs.blacksmith.exit_warn_crystal',
	exitWarnCrystal: '那块巨型水晶还在下面呢。你要是能砸了它，我多付点。',
	exitWarnGnollKey: 'actors.mobs.npcs.blacksmith.exit_warn_gnoll',
	exitWarnGnoll: '那只豺狼地卜师还在下面呢。你要是能干掉它，我多付点。',
	exitYesKey: 'actors.mobs.npcs.blacksmith.exit_yes',
	exitYes: '我挖完了',
	exitNoKey: 'actors.mobs.npcs.blacksmith.exit_no',
	exitNo: '还没',
	windowPromptKey: 'windows.wndblacksmith.prompt',
	windowPrompt:
		'行，说好的买卖就得算数。我能给你做这些。我只跟已鉴定、未诅咒的东西打交道。\n\n_当前人情：%d_',
	pickaxeButtonKey: 'windows.wndblacksmith.pickaxe',
	pickaxeButton:
		'_镐子（%d 人情）：_ 我猜你要是想要，我可以把这把镐子还给你。我还有的是。',
	pickaxeVerifyKey: 'windows.wndblacksmith.pickaxe_verify',
	pickaxeVerify:
		'你确定要这老东西？这附近的岩石可不像矿里那么软，你拿到它也没法再挖了。',
	pickaxeFreeKey: 'windows.wndblacksmith.pickaxe_free',
	pickaxeFree: '呃，你干得不错，这只当我白送你了。',
	pickaxeYesKey: 'windows.wndblacksmith.pickaxe_yes',
	pickaxeYes: '对，我要它。',
	pickaxeNoKey: 'windows.wndblacksmith.pickaxe_no',
	pickaxeNo: '算了。',
	reforgeButtonKey: 'windows.wndblacksmith.reforge',
	reforgeButton:
		'_重铸（%d 人情）：_ 我可以把两件同类型的物品重铸成一件品质更高的。',
	hardenButtonKey: 'windows.wndblacksmith.harden',
	hardenButton:
		'_硬化（%d 人情）：_ 我可以硬化一件武器或护甲，让它更容易保住附魔或雕文。',
	upgradeButtonKey: 'windows.wndblacksmith.upgrade',
	upgradeButton: '_升级（%d 人情）：_ 你要是有低于 +2 的物品，我可以帮你升一级。',
	smithButtonKey: 'windows.wndblacksmith.smith',
	smithButton:
		'_打造（%d 人情）：_ 我可以从零给你打一件武器或护甲。阶层更高，多半还带强化，而且你能挑一挑要什么。',
	smithVerifyKey: 'windows.wndblacksmith.smith_verify',
	smithVerify: '行，我先把炉子烧热，然后你就能挑你想要的了。',
	smithYesKey: 'windows.wndblacksmith.smith_yes',
	smithYes: '行，烧炉子吧。',
	smithNoKey: 'windows.wndblacksmith.smith_no',
	smithNo: '算了。',
	cashoutButtonKey: 'windows.wndblacksmith.cashout',
	cashoutButton:
		'_兑现（全部人情）：_ 我可以直接把我手头攒的一些普通金币给你，一点人情换一枚。',
	cashoutVerifyKey: 'windows.wndblacksmith.cashout_verify',
	cashoutVerify: '行，那就是 %d 枚金币。不过之后我可就不给你干活了！',
	cashoutYesKey: 'windows.wndblacksmith.cashout_yes',
	cashoutYes: '把金币给我。',
	cashoutNoKey: 'windows.wndblacksmith.cashout_no',
	cashoutNo: '算了。',
	reforgeMessageKey: 'windows.wndblacksmith$wndreforge.message',
	reforgeMessage:
		'行，我可以把两件已鉴定的同类型物品重铸。较弱的那件会被毁掉，用来给较强的那件升一级。如果两件等级一样，我就保留左边那件。',
	reforgePromptKey: 'windows.wndblacksmith$wndreforge.prompt',
	reforgePrompt: '重铸物品',
	reforgeConfirmKey: 'windows.wndblacksmith$wndreforge.reforge',
	reforgeConfirm: '重铸它们',
	hardenPromptKey: 'windows.wndblacksmith$hardenselector.prompt',
	hardenPrompt: '硬化物品',
	upgradePromptKey: 'windows.wndblacksmith$upgradeselector.prompt',
	upgradePrompt: '升级物品',
	smithPromptKey: 'windows.wndblacksmith$wndsmith.prompt',
	smithPrompt: '行，这就是我能打出来的东西。炉子已经烧好了，快挑吧。',
	confirmKey: 'windows.wndsadghost.confirm',
	confirm: '确定',
	cancelKey: 'windows.wndsadghost.cancel',
	cancel: '取消',
})

export type BlacksmithHeroClass = 'warrior' | 'rogue' | 'mage' | 'huntress' | 'duelist' | 'cleric'

export interface BlacksmithDialogueText {
	readonly key: string
	readonly text: string
}

export interface BlacksmithDialogue {
	readonly titleKey: string
	readonly title: string
	readonly textKey: string
	readonly textKeys: readonly string[]
	readonly text: string
}

/** `Messages.titleCase(hero.name())` for the English/Chinese title-case path. */
export function blacksmithTitleCase(name: string): string {
	const noCaps = new Set(['a', 'an', 'and', 'of', 'by', 'to', 'the', 'x', 'for'])
	let result = ''
	for (const word of name.split(/(?<=\s)/u)) {
		const trimmed = word.trim().toLowerCase().replace(/[:0-9]/g, '')
		result += noCaps.has(trimmed) ? word : word.slice(0, 1).toUpperCase() + word.slice(1)
	}
	return result.slice(0, 1).toUpperCase() + result.slice(1)
}

const HERO_CLASS_INTRO: Readonly<Record<BlacksmithHeroClass, { readonly key: string; readonly text: string }>> =
	Object.freeze({
		warrior: Object.freeze({ key: BLACKSMITH_MESSAGES.introWarriorKey, text: BLACKSMITH_MESSAGES.introWarrior }),
		mage: Object.freeze({ key: BLACKSMITH_MESSAGES.introMageKey, text: BLACKSMITH_MESSAGES.introMage }),
		rogue: Object.freeze({ key: BLACKSMITH_MESSAGES.introRogueKey, text: BLACKSMITH_MESSAGES.introRogue }),
		huntress: Object.freeze({ key: BLACKSMITH_MESSAGES.introHuntressKey, text: BLACKSMITH_MESSAGES.introHuntress }),
		duelist: Object.freeze({ key: BLACKSMITH_MESSAGES.introDuelistKey, text: BLACKSMITH_MESSAGES.introDuelist }),
		cleric: Object.freeze({ key: BLACKSMITH_MESSAGES.introClericKey, text: BLACKSMITH_MESSAGES.introCleric }),
	})

const TYPE_INTRO: Readonly<Record<BlacksmithQuestType, { readonly key: string; readonly text: string }>> =
	Object.freeze({
		1: Object.freeze({ key: BLACKSMITH_MESSAGES.introCrystalKey, text: BLACKSMITH_MESSAGES.introCrystal }),
		2: Object.freeze({ key: BLACKSMITH_MESSAGES.introGnollKey, text: BLACKSMITH_MESSAGES.introGnoll }),
	})

const TYPE_REMINDER: Readonly<Record<BlacksmithQuestType, { readonly key: string; readonly text: string }>> =
	Object.freeze({
		1: Object.freeze({ key: BLACKSMITH_MESSAGES.reminderCrystalKey, text: BLACKSMITH_MESSAGES.reminderCrystal }),
		2: Object.freeze({ key: BLACKSMITH_MESSAGES.reminderGnollKey, text: BLACKSMITH_MESSAGES.reminderGnoll }),
	})

/** `WndQuest(msg1)` then `WndQuest(msg2)` after the pickaxe has been handed over. */
export function blacksmithIntroDialoguePages(
	type: BlacksmithQuestType,
	heroClass: BlacksmithHeroClass,
): readonly [BlacksmithDialogue, BlacksmithDialogue] {
	const classIntro = HERO_CLASS_INTRO[heroClass]
	if (classIntro === undefined) throw new RangeError(`Unknown hero class ${String(heroClass)}`)
	const typeIntro = TYPE_INTRO[type]
	return Object.freeze([
		Object.freeze({
			titleKey: BLACKSMITH_NAME_KEY,
			title: BLACKSMITH_NAME,
			textKey: classIntro.key,
			textKeys: Object.freeze([classIntro.key, BLACKSMITH_MESSAGES.introStartKey]),
			text: `${classIntro.text}\n\n${BLACKSMITH_MESSAGES.introStart}`,
		}),
		Object.freeze({
			titleKey: BLACKSMITH_NAME_KEY,
			title: BLACKSMITH_NAME,
			textKey: typeIntro.key,
			textKeys: Object.freeze([typeIntro.key]),
			text: typeIntro.text,
		}),
	])
}

export function blacksmithReminderDialogue(
	type: BlacksmithQuestType,
): BlacksmithDialogue {
	const reminder = TYPE_REMINDER[type]
	return Object.freeze({
		titleKey: BLACKSMITH_NAME_KEY,
		title: BLACKSMITH_NAME,
		textKey: reminder.key,
		textKeys: Object.freeze([BLACKSMITH_MESSAGES.reminderKey, reminder.key]),
		text: `${BLACKSMITH_MESSAGES.reminder}\n\n${reminder.text}`,
	})
}

/** The `MiningLevel.activateTransition` warning text, reused as the hand-in prompt. */
export function blacksmithDeliveryWarning(
	darkGoldQuantity: number,
	type: BlacksmithQuestType,
	bossBeaten: boolean,
): BlacksmithDialogue {
	let warnKey: string
	let warn: string
	if (darkGoldQuantity < 10) {
		warnKey = BLACKSMITH_MESSAGES.exitWarnNoneKey
		warn = BLACKSMITH_MESSAGES.exitWarnNone
	} else if (darkGoldQuantity < 20) {
		warnKey = BLACKSMITH_MESSAGES.exitWarnLowKey
		warn = BLACKSMITH_MESSAGES.exitWarnLow
	} else if (darkGoldQuantity < 30) {
		warnKey = BLACKSMITH_MESSAGES.exitWarnMedKey
		warn = BLACKSMITH_MESSAGES.exitWarnMed
	} else if (darkGoldQuantity < 40) {
		warnKey = BLACKSMITH_MESSAGES.exitWarnHighKey
		warn = BLACKSMITH_MESSAGES.exitWarnHigh
	} else {
		warnKey = BLACKSMITH_MESSAGES.exitWarnFullKey
		warn = BLACKSMITH_MESSAGES.exitWarnFull
	}
	const typeKey = type === 1 ? BLACKSMITH_MESSAGES.exitWarnCrystalKey : BLACKSMITH_MESSAGES.exitWarnGnollKey
	const typeText = type === 1 ? BLACKSMITH_MESSAGES.exitWarnCrystal : BLACKSMITH_MESSAGES.exitWarnGnoll
	return Object.freeze({
		titleKey: BLACKSMITH_NAME_KEY,
		title: BLACKSMITH_NAME,
		textKey: warnKey,
		textKeys: bossBeaten ? Object.freeze([warnKey]) : Object.freeze([warnKey, typeKey]),
		text: bossBeaten ? warn : `${warn}\n\n${typeText}`,
	})
}

export function blacksmithGetLostDialogue(): BlacksmithDialogue {
	return Object.freeze({
		titleKey: BLACKSMITH_NAME_KEY,
		title: BLACKSMITH_NAME,
		textKey: BLACKSMITH_MESSAGES.getLostKey,
		textKeys: Object.freeze([BLACKSMITH_MESSAGES.getLostKey]),
		text: BLACKSMITH_MESSAGES.getLost,
	})
}

export function blacksmithLostPickDialogue(): BlacksmithDialogue {
	return Object.freeze({
		titleKey: BLACKSMITH_NAME_KEY,
		title: BLACKSMITH_NAME,
		textKey: BLACKSMITH_MESSAGES.lostPickKey,
		textKeys: Object.freeze([BLACKSMITH_MESSAGES.lostPickKey]),
		text: BLACKSMITH_MESSAGES.lostPick,
	})
}

export interface BlacksmithPurchaseDialogue {
	readonly titleKey: string
	readonly title: string
	readonly promptKey: string
	readonly prompt: string
	readonly freeKey: string | null
	readonly free: string | null
	readonly yesKey: string
	readonly yes: string
	readonly noKey: string
	readonly no: string
}

/** `WndBlacksmith` pickaxe button -> `WndOptions(pickaxe_verify)`. */
export function blacksmithPickaxePurchaseDialogue(free: boolean): BlacksmithPurchaseDialogue {
	return Object.freeze({
		titleKey: BLACKSMITH_NAME_KEY,
		title: BLACKSMITH_NAME,
		promptKey: BLACKSMITH_MESSAGES.pickaxeVerifyKey,
		prompt: BLACKSMITH_MESSAGES.pickaxeVerify,
		freeKey: free ? BLACKSMITH_MESSAGES.pickaxeFreeKey : null,
		free: free ? BLACKSMITH_MESSAGES.pickaxeFree : null,
		yesKey: BLACKSMITH_MESSAGES.pickaxeYesKey,
		yes: BLACKSMITH_MESSAGES.pickaxeYes,
		noKey: BLACKSMITH_MESSAGES.pickaxeNoKey,
		no: BLACKSMITH_MESSAGES.pickaxeNo,
	})
}

export interface BlacksmithWindowButton {
	readonly option: 'pickaxe' | 'reforge' | 'harden' | 'upgrade' | 'smith' | 'cashout'
	readonly labelKey: string
	readonly label: string
	readonly cost: number | null
	readonly enabled: boolean
}

export interface BlacksmithWindowState {
	readonly favor: number
	readonly promptKey: string
	readonly prompt: string
	readonly buttons: readonly BlacksmithWindowButton[]
	readonly pickaxeAvailable: boolean
}

/** `WndBlacksmith`: prompt + the six RedButtons in upstream order. */
export function blacksmithWindowState(input: {
	readonly favor: number
	readonly freePickaxe: boolean
	readonly reforges: number
	readonly hardens: number
	readonly upgrades: number
	readonly hasPickaxe: boolean
}): BlacksmithWindowState {
	const pickaxeCost = blacksmithPickaxeCost(input.freePickaxe)
	const reforgeCost = blacksmithReforgeCost(input.reforges)
	const hardenCost = blacksmithHardenCost(input.hardens)
	const upgradeCost = blacksmithUpgradeCost(input.upgrades)
	const smithCost = BLACKSMITH_SMITH_COST
	const format = (template: string, value: number): string => template.split('%d').join(String(value))
	return Object.freeze({
		favor: input.favor,
		promptKey: BLACKSMITH_MESSAGES.windowPromptKey,
		prompt: format(BLACKSMITH_MESSAGES.windowPrompt, input.favor),
		pickaxeAvailable: input.hasPickaxe,
		buttons: Object.freeze([
			Object.freeze({
				option: 'pickaxe' as const,
				labelKey: BLACKSMITH_MESSAGES.pickaxeButtonKey,
				label: format(BLACKSMITH_MESSAGES.pickaxeButton, pickaxeCost),
				cost: pickaxeCost,
				enabled: input.hasPickaxe && input.favor >= pickaxeCost,
			}),
			Object.freeze({
				option: 'reforge' as const,
				labelKey: BLACKSMITH_MESSAGES.reforgeButtonKey,
				label: format(BLACKSMITH_MESSAGES.reforgeButton, reforgeCost),
				cost: reforgeCost,
				enabled: input.favor >= reforgeCost,
			}),
			Object.freeze({
				option: 'harden' as const,
				labelKey: BLACKSMITH_MESSAGES.hardenButtonKey,
				label: format(BLACKSMITH_MESSAGES.hardenButton, hardenCost),
				cost: hardenCost,
				enabled: input.favor >= hardenCost,
			}),
			Object.freeze({
				option: 'upgrade' as const,
				labelKey: BLACKSMITH_MESSAGES.upgradeButtonKey,
				label: format(BLACKSMITH_MESSAGES.upgradeButton, upgradeCost),
				cost: upgradeCost,
				enabled: input.favor >= upgradeCost,
			}),
			Object.freeze({
				option: 'smith' as const,
				labelKey: BLACKSMITH_MESSAGES.smithButtonKey,
				label: format(BLACKSMITH_MESSAGES.smithButton, smithCost),
				cost: smithCost,
				enabled: input.favor >= smithCost,
			}),
			Object.freeze({
				option: 'cashout' as const,
				labelKey: BLACKSMITH_MESSAGES.cashoutButtonKey,
				label: BLACKSMITH_MESSAGES.cashoutButton,
				cost: null,
				enabled: input.favor > 0,
			}),
		]),
	})
}

export const BLACKSMITH_DIALOGUE_KEYS = Object.freeze({
	name: BLACKSMITH_NAME_KEY,
	windowPrompt: BLACKSMITH_MESSAGES.windowPromptKey,
	reforgeMessage: BLACKSMITH_MESSAGES.reforgeMessageKey,
	reforgePrompt: BLACKSMITH_MESSAGES.reforgePromptKey,
	hardenPrompt: BLACKSMITH_MESSAGES.hardenPromptKey,
	upgradePrompt: BLACKSMITH_MESSAGES.upgradePromptKey,
	smithPrompt: BLACKSMITH_MESSAGES.smithPromptKey,
	smithVerify: BLACKSMITH_MESSAGES.smithVerifyKey,
	cashoutVerify: BLACKSMITH_MESSAGES.cashoutVerifyKey,
	confirm: BLACKSMITH_MESSAGES.confirmKey,
	cancel: BLACKSMITH_MESSAGES.cancelKey,
})

export const BLACKSMITH_DIALOGUE_TEXT = Object.freeze({
	reforgeMessage: BLACKSMITH_MESSAGES.reforgeMessage,
	reforgePrompt: BLACKSMITH_MESSAGES.reforgePrompt,
	hardenPrompt: BLACKSMITH_MESSAGES.hardenPrompt,
	upgradePrompt: BLACKSMITH_MESSAGES.upgradePrompt,
	smithPrompt: BLACKSMITH_MESSAGES.smithPrompt,
	smithVerify: BLACKSMITH_MESSAGES.smithVerify,
	smithNo: BLACKSMITH_MESSAGES.smithNo,
	cashoutVerify: BLACKSMITH_MESSAGES.cashoutVerify,
	confirm: BLACKSMITH_MESSAGES.confirm,
	cancel: BLACKSMITH_MESSAGES.cancel,
})

export function blacksmithSmithVerifyText(): string {
	return BLACKSMITH_MESSAGES.smithVerify
}

export function blacksmithCashoutVerifyText(favor: number): string {
	return BLACKSMITH_MESSAGES.cashoutVerify.split('%d').join(String(favor))
}

/* -------------------------------------------------------------------------- */
/* Window geometry (upstream constants)                                      */
/* -------------------------------------------------------------------------- */

export const BLACKSMITH_WINDOW_SPEC = Object.freeze({
	widthP: 120,
	widthL: 180,
	gap: 2,
	pickaxeButtonRect: '(0, pos, width, reqHeight)',
	buttonOrder: Object.freeze(['pickaxe', 'reforge', 'harden', 'upgrade', 'smith', 'cashout']),
	buttonJustification: 'leftJustify + multiline',
	titleIcon: 'troll.sprite()',
	title: 'Messages.titleCase(troll.name())',
	reforge: Object.freeze({
		width: 120, buttonSize: 32, gap: 2, buttonGap: 5,
		item1Rect: '((WIDTH - BTN_GAP) / 2 - BTN_SIZE, message.top() + message.height() + BTN_GAP, BTN_SIZE, BTN_SIZE)',
		item2Rect: '(btnItem1.right() + BTN_GAP, btnItem1.top(), BTN_SIZE, BTN_SIZE)',
		confirmRect: '(0, btnItem1.bottom() + BTN_GAP, WIDTH, 20)',
		enableRule: 'both items present, same class, not the same instance',
	}),
	smith: Object.freeze({
		width: 128, buttonSize: 28, buttonGap: 4, gap: 2,
		buttonRect: '(count*(WIDTH - BTN_GAP)/rewards.size - BTN_SIZE, message.top() + message.height() + BTN_GAP, BTN_SIZE, BTN_SIZE)',
		noBackButton: true,
		rewardWindow: 'WndInfoItem + RedButton(confirm) + RedButton(cancel)',
	}),
})

/* -------------------------------------------------------------------------- */
/* Save contract                                                             */
/* -------------------------------------------------------------------------- */

export interface BlacksmithStoredAffix {
	readonly affixId: string
	readonly upstreamClass: string
	readonly tier: EquipmentAffixTier
	readonly runtimeSupported: boolean
	readonly runtimeId: string | null
}

/** Versioned, JSON-safe `Blacksmith.Quest.storeInBundle` equivalent. */
export interface BlacksmithQuestSave {
	readonly schema: typeof BLACKSMITH_QUEST_SCHEMA
	readonly version: typeof BLACKSMITH_QUEST_VERSION
	readonly spawned: boolean
	readonly type?: BlacksmithQuestType
	readonly given?: boolean
	readonly started?: boolean
	readonly bossBeaten?: boolean
	readonly completed?: boolean
	readonly favor?: number
	readonly pickaxe?: ItemState | null
	readonly freePickaxe?: boolean
	readonly reforges?: number
	readonly hardens?: number
	readonly upgrades?: number
	readonly smiths?: number
	readonly smithRewards?: readonly ItemState[] | null
	/** Project-local: `generateRewards` already ran for this run. */
	readonly rewardsRolled?: boolean
	readonly smithEnchant?: BlacksmithStoredAffix | null
	readonly smithGlyph?: BlacksmithStoredAffix | null
}

export type BlacksmithQuestStage =
	| 'unspawned'
	| 'awaiting-quest'
	| 'quest-given'
	| 'reward-unavailable'
	| 'completed'

export interface BlacksmithQuestSnapshot {
	readonly spawned: boolean
	readonly type: BlacksmithQuestType | null
	readonly given: boolean
	readonly started: boolean
	readonly bossBeaten: boolean
	readonly completed: boolean
	readonly favor: number
	readonly freePickaxe: boolean
	readonly reforges: number
	readonly hardens: number
	readonly upgrades: number
	readonly smiths: number
	readonly pickaxe: ItemState | null
	readonly smithRewards: readonly ItemState[] | null
	readonly smithEnchant: BlacksmithStoredAffix | null
	readonly smithGlyph: BlacksmithStoredAffix | null
	readonly stage: BlacksmithQuestStage
	readonly rewardsAvailable: boolean
}

export function createInitialBlacksmithQuestSave(type: BlacksmithQuestType): BlacksmithQuestSave {
	return Object.freeze({
		schema: BLACKSMITH_QUEST_SCHEMA,
		version: BLACKSMITH_QUEST_VERSION,
		spawned: true,
		type,
		given: false,
		started: false,
		bossBeaten: false,
		completed: false,
		favor: 0,
		pickaxe: null,
		freePickaxe: false,
		reforges: 0,
		hardens: 0,
		upgrades: 0,
		smiths: 0,
		smithRewards: null,
		rewardsRolled: false,
		smithEnchant: null,
		smithGlyph: null,
	})
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonNegativeInteger(value: unknown): boolean {
	return Number.isSafeInteger(value) && Number(value) >= 0
}

function isItemStateLike(value: unknown): boolean {
	if (!isRecord(value)) return false
	return typeof value.id === 'string' && value.id.length > 0
		&& typeof value.typeId === 'string' && value.typeId.length > 0
		&& isNonNegativeInteger(value.quantity) && Number(value.quantity) > 0
		&& Number.isInteger(value.level)
		&& typeof value.levelKnown === 'boolean' && typeof value.identified === 'boolean'
		&& typeof value.cursed === 'boolean' && typeof value.cursedKnown === 'boolean'
		&& isRecord(value.location) && Array.isArray(value.components)
}

function isStoredAffix(value: unknown): value is BlacksmithStoredAffix {
	if (!isRecord(value)) return false
	return typeof value.affixId === 'string' && value.affixId.length > 0
		&& typeof value.upstreamClass === 'string' && value.upstreamClass.length > 0
		&& (value.tier === 'common' || value.tier === 'uncommon' || value.tier === 'rare')
		&& typeof value.runtimeSupported === 'boolean'
		&& (value.runtimeId === null || (typeof value.runtimeId === 'string' && value.runtimeId.length > 0))
}

/** Strict validation used by the `quest:blacksmith` component codec. */
export function isBlacksmithQuestSave(value: unknown): value is BlacksmithQuestSave {
	if (!isRecord(value)) return false
	if (value.schema !== BLACKSMITH_QUEST_SCHEMA || value.version !== BLACKSMITH_QUEST_VERSION) return false
	if (typeof value.spawned !== 'boolean') return false
	if (!value.spawned) return true
	if (value.type !== 1 && value.type !== 2) return false
	for (const key of ['given', 'started', 'bossBeaten', 'completed', 'freePickaxe'] as const) {
		if (typeof value[key] !== 'boolean') return false
	}
	for (const key of ['favor', 'reforges', 'hardens', 'upgrades', 'smiths'] as const) {
		if (!isNonNegativeInteger(value[key])) return false
	}
	if (value.pickaxe !== null && value.pickaxe !== undefined && !isItemStateLike(value.pickaxe)) return false
	if (value.smithRewards !== null && value.smithRewards !== undefined) {
		if (!Array.isArray(value.smithRewards) || !value.smithRewards.every(isItemStateLike)) return false
	}
	if (value.rewardsRolled !== undefined && typeof value.rewardsRolled !== 'boolean') return false
	if (value.smithEnchant !== null && value.smithEnchant !== undefined && !isStoredAffix(value.smithEnchant)) return false
	if (value.smithGlyph !== null && value.smithGlyph !== undefined && !isStoredAffix(value.smithGlyph)) return false
	return true
}

/* -------------------------------------------------------------------------- */
/* Gaps                                                                      */
/* -------------------------------------------------------------------------- */

export type BlacksmithGapArea =
	| 'generation' | 'engine' | 'reward' | 'persistence' | 'ui' | 'score' | 'audio' | 'dependency'

export type BlacksmithGapSeverity = 'blocker' | 'partial' | 'info'

export interface BlacksmithGap {
	readonly code: string
	readonly area: BlacksmithGapArea
	readonly severity: BlacksmithGapSeverity
	readonly detail: string
}

export const BLACKSMITH_STATIC_GAPS: readonly BlacksmithGap[] = Object.freeze([
	Object.freeze({
		code: 'mining-level-remaining-gaps', area: 'generation', severity: 'partial',
		detail: 'Normal CRYSTAL/GNOLL MiningLevel generation, same-depth branch stairs, entry/exit confirmations and task completion are implemented. Remaining: dormant FUNGI quest, type-specific Caves quest tileset/custom tiles and music presentation, Bones provider (REMAINS/haunted heaps), and the Vault branch.',
	}),
	Object.freeze({
		code: 'mining-uses-caves-veins', area: 'engine', severity: 'partial',
		detail: 'MiningLevel now supports all four adjacent mining terrains. The older slice that mines WALL_DECO veins on Caves 12-14 while the quest is active is retained so dark gold stays obtainable from the main branch; Terrain.change to EMPTY_DECO, the 1-turn cost and the every-5-pieces message follow upstream.',
	}),
	Object.freeze({
		code: 'quest-completes-at-hand-in', area: 'engine', severity: 'partial',
		detail: 'MiningLevel.activateTransition now completes the quest through exit_yes before switching floors. The earlier slice that also accepts a DarkGold hand-in at the Caves Blacksmith remains; it reuses the same exit_warn_* text and favor arithmetic (min(2000, qty*50), +1000 boss, freePickaxe at 2500).',
	}),
	Object.freeze({
		code: 'landmark-and-score-not-modeled', area: 'score', severity: 'partial',
		detail: 'Notes.Landmark.TROLL and Statistics.questScores[2] += favor have no journal/statistics field. The favor amount is emitted on the completion event instead of being persisted as a quest score.',
	}),
	Object.freeze({
		code: 'harden-and-upgrade-loss-rolls', area: 'engine', severity: 'partial',
		detail: 'The port only models good enchantments/glyphs (no curse-infusion enchants), so Weapon/Armor.upgrade enchant-loss rolls cannot occur; hardening simply sets enchantHardened/glyphHardened. Wand/Ring upgrades still consume their exact Random.Int(3) curse-clear draw.',
	}),
	Object.freeze({
		code: 'reforge-missile-set-tracker', area: 'engine', severity: 'partial',
		detail: 'Reforging a thrown Weapon resets MissileWeapon durability/extraThrownLeft in the port, but MissileWeapon.UpgradedSetTracker (and the destroyed item\'s set cap) is not modeled.',
	}),
	Object.freeze({
		code: 'reforge-armor-seal-drop', area: 'engine', severity: 'partial',
		detail: 'The destroyed armor\'s BrokenSeal attachment is dropped at the hero cell with its level preserved; the WarriorShield max-shield recompute and seal Catalog hooks are elsewhere.',
	}),
	Object.freeze({
		code: 'unported-reward-affixes', area: 'reward', severity: 'partial',
		detail: 'Weapon.Enchantment.random()/Armor.Glyph.random() roll the exact upstream pool. Affixes without a runtime id (Kinetic, Corrupting, Crystal, Blooming, Eldritch, Projecting, Vorpal, Potential, Camouflage, Flow, Affection, and the curses) are stored as equipmentAffix* metadata with the schema field left null; no other affix is substituted.',
	}),
	Object.freeze({
		code: 'rewards-rolled-on-first-talk', area: 'persistence', severity: 'partial',
		detail: 'Upstream Blacksmith.Quest.spawn calls generateRewards(true) inside CavesLevel.initRooms, so the four rewards are rolled in the layer RNG stream. The port rolls them on the first Blacksmith interaction with the run RNG (generation has no live content factory), then stores them in the quest component. The reward set is stable across save/load and seeds, but its RNG position differs from upstream.',
	}),
	Object.freeze({
		code: 'menu-verifications-folded', area: 'engine', severity: 'partial',
		detail: 'WndBlacksmith opens WndOptions for pickaxe/smith/cashout verification before acting. The engine protocol exposes one confirmation menu and applies the action on confirm, so the intermediate yes/no windows are not separate requests (their labels/text are still emitted).',
	}),
	Object.freeze({
		code: 'reforge-two-step-selection', area: 'engine', severity: 'partial',
		detail: 'WndReforge shows two ItemButtons in one window and enables Reforge only when both slots hold the same class. The engine resolves this as two sequential item selections (first, then same-class second), so a mismatched pair can never be submitted; the intermediate "disabled button" state is not represented.',
	}),
	Object.freeze({
		code: 'no-blacksmith-windows', area: 'ui', severity: 'partial',
		detail: 'WndBlacksmith / WndReforge / WndSmith / WndOptions have no Vue renderer. The engine exposes the menu as a confirmation request with the upstream cost labels and enabled flags; item choices use the generic item-selection protocol.',
	}),
	Object.freeze({
		code: 'audio-and-particles', area: 'audio', severity: 'info',
		detail: 'Sample EVOKE/MINE cues, CellEmitter bursts, PixelScene.shake and the furnace/vein visuals are presentation-only and not emitted.',
	}),
])

/* -------------------------------------------------------------------------- */
/* Dependency injection                                                      */
/* -------------------------------------------------------------------------- */

export interface BlacksmithItemGenerator {
	randomWeapon(floorSet: number, useDecks: boolean): GeneratorItemResult<ItemState>
	randomMissile(floorSet: number, useDecks: boolean): GeneratorItemResult<ItemState>
	randomArmor(floorSet: number): GeneratorItemResult<ItemState>
	undoDrop(upstreamClass: string): void
}

export interface BlacksmithQuestDependencies {
	readonly rng: GeneratorRandom
	/** The run's live-ish equipment generator (the port owns a fresh deck state). */
	readonly generatorFactory: (context: { readonly rng: GeneratorRandom; readonly depth: number }) => BlacksmithItemGenerator
	readonly createItem: (
		typeId: string,
		id: string,
		location: ItemLocation,
		quantity: number,
		options?: { readonly level?: number; readonly identified?: boolean; readonly levelKnown?: boolean; readonly cursedKnown?: boolean; readonly cursed?: boolean },
	) => ItemState
	readonly nextItemId: () => string
	readonly location: ItemLocation
	readonly depth: number
	/** ParchmentScrap.trinketLevel(): -1 when absent. */
	readonly parchmentScrapLevel?: number
}

export type BlacksmithAllowanceContext = {
	readonly upgradable: boolean
	readonly weaponClass?: 'melee' | 'missile'
	readonly category: string
}

/**
 * `WndReforge.itemSelectable`: identified, uncursed and upgradable. The port
 * restricts the final upgrade to categories it can actually upgrade.
 */
export function isBlacksmithReforgeSelectable(
	item: ItemState,
	definition: BlacksmithAllowanceContext | undefined,
): boolean {
	if (!definition || !definition.upgradable) return false
	if (!item.identified || item.cursed) return false
	return ['weapon', 'armor', 'wand', 'ring'].includes(definition.category)
}

/** `HardenSelector.itemSelectable`. */
export function isBlacksmithHardenSelectable(
	item: ItemState,
	definition: BlacksmithAllowanceContext | undefined,
): boolean {
	if (!definition || !definition.upgradable) return false
	if (!item.identified || item.cursed) return false
	const component = item.components.find(entry =>
		entry.typeId === 'content:weapon' || entry.typeId === 'content:armor')
	if (!component) return false
	if (component.typeId === 'content:weapon') return component.data.enchantHardened !== true
	return component.data.glyphHardened !== true
}

/** `UpgradeSelector.itemSelectable`: level() < 2 (the raw level, not trueLevel). */
export function isBlacksmithUpgradeSelectable(
	item: ItemState,
	definition: BlacksmithAllowanceContext | undefined,
): boolean {
	if (!definition || !definition.upgradable) return false
	if (!item.identified || item.cursed) return false
	if (!['weapon', 'armor', 'wand', 'ring'].includes(definition.category)) return false
	return item.level < 2
}

export function blacksmithHasGoodAffix(item: ItemState): 'weapon' | 'armor' | null {
	for (const component of item.components) {
		if (component.typeId === 'content:weapon' && typeof component.data.enchantment === 'string' && component.data.enchantment) return 'weapon'
		if (component.typeId === 'content:armor' && typeof component.data.glyph === 'string' && component.data.glyph) return 'armor'
	}
	return null
}

/* -------------------------------------------------------------------------- */
/* Errors                                                                    */
/* -------------------------------------------------------------------------- */

export type BlacksmithErrorCode =
	| 'missing-dependency'
	| 'invalid-save'
	| 'invalid-state'
	| 'not-spawned'
	| 'already-completed'
	| 'not-completed'
	| 'no-favor'
	| 'not-enough-favor'
	| 'no-pickaxe'
	| 'reforge-mismatch'
	| 'reforge-unavailable'
	| 'reward-generation-failed'
	| 'reward-unavailable'

export class BlacksmithError extends Error {
	readonly code: BlacksmithErrorCode

	constructor(code: BlacksmithErrorCode, message: string) {
		super(message)
		this.name = 'BlacksmithError'
		this.code = code
	}
}

/* -------------------------------------------------------------------------- */
/* Affix rolls                                                               */
/* -------------------------------------------------------------------------- */

function storedAffix(definition: EquipmentAffixDefinition): BlacksmithStoredAffix {
	return Object.freeze({
		affixId: definition.affixId,
		upstreamClass: definition.upstreamClass,
		tier: definition.tier,
		runtimeSupported: definition.runtimeSupported,
		runtimeId: definition.runtimeId,
	})
}

/**
 * `Weapon.Enchantment.random()` / `Armor.Glyph.random()`: `Random.chances`
 * over [50, 40, 10], then a uniform `Random.element` inside the tier.
 */
function rollStoredAffix(rng: GeneratorRandom, pool: EquipmentAffixPool): BlacksmithStoredAffix | null {
	const tierIndex = rng.chances(pool.typeWeights)
	const members = tierIndex === 0 ? pool.common : tierIndex === 1 ? pool.uncommon : tierIndex === 2 ? pool.rare : undefined
	if (!members) return null
	const definition = members[rng.Int(members.length)]
	return definition ? storedAffix(definition) : null
}

function affixFromSave(value: unknown, pool: EquipmentAffixPool): BlacksmithStoredAffix | null {
	if (value === null || value === undefined) return null
	if (!isStoredAffix(value)) return null
	const match = pool.all.find(entry => entry.affixId === value.affixId) ?? pool.all.find(entry => entry.upstreamClass === value.upstreamClass)
	if (match) return storedAffix(match)
	return value
}

/**
 * `Weapon.enchant(smithEnchant)` / `Armor.inscribe(smithGlyph)`: write the
 * runtime id when it exists, always keep the exact upstream affix metadata.
 */
export function applyBlacksmithAffix(
	item: ItemState,
	kind: 'weapon' | 'armor',
	affix: BlacksmithStoredAffix | null,
): ItemState {
	if (affix === null) return item
	const typeId = kind === 'weapon' ? 'content:weapon' : 'content:armor'
	const field = kind === 'weapon' ? 'enchantment' : 'glyph'
	const components = item.components.map(component => {
		if (component.typeId !== typeId) return component
		const data: { [key: string]: unknown } = {
			...component.data,
			equipmentAffixId: affix.affixId,
			equipmentAffixClass: affix.upstreamClass,
			equipmentAffixTier: affix.tier,
			equipmentAffixRuntimeSupported: affix.runtimeSupported,
		}
		if (affix.runtimeId !== null) data.equipmentAffixRuntimeId = affix.runtimeId
		if (affix.runtimeSupported && affix.runtimeId !== null) data[field] = affix.runtimeId
		return Object.freeze({ ...component, data: Object.freeze(data) as JsonObject })
	})
	return Object.freeze({ ...item, components: Object.freeze(components) })
}

function stripAffix(item: ItemState, level: number): ItemState {
	const components = item.components.map(component => {
		if (component.typeId !== 'content:weapon' && component.typeId !== 'content:armor') return component
		const data: { [key: string]: unknown } = { ...component.data }
		for (const key of [
			'equipmentAffixId',
			'equipmentAffixClass',
			'equipmentAffixTier',
			'equipmentAffixRuntimeSupported',
			'equipmentAffixRuntimeId',
		]) delete data[key]
		if (component.typeId === 'content:weapon') {
			data.enchantment = null
			data.enchantHardened = false
			data.curseInfusionBonus = false
			data.masteryPotionBonus = false
			data.augment = 'none'
		} else {
			data.glyph = null
			data.glyphHardened = false
			data.curseInfusionBonus = false
			data.masteryPotionBonus = false
			data.augment = 'none'
		}
		return Object.freeze({ ...component, data: Object.freeze(data) as JsonObject })
	})
	return Object.freeze({
		...item,
		level,
		cursed: false,
		levelKnown: false,
		cursedKnown: false,
		identified: false,
		components: Object.freeze(components),
	})
}

/**
 * `Item.level(int)` post-processing in `Blacksmith.Quest.generateRewards`:
 * reset the level, clear the rolled enchant/glyph, and clear the curse.
 */
function prepareRewardItem(item: ItemState, level: number): ItemState {
	return stripAffix(item, level)
}

/** `item.level(rewardLevel)` equivalent for the claim step. */
export function blacksmithIdentifiedItem(item: ItemState): ItemState {
	return Object.freeze({ ...item, identified: true, levelKnown: true, cursedKnown: true })
}

/* -------------------------------------------------------------------------- */
/* Item upgrade helpers                                                      */
/* -------------------------------------------------------------------------- */

export interface BlacksmithUpgradeDefinition {
	readonly category: string
	readonly upgradable: boolean
	readonly weaponClass?: 'melee' | 'missile'
	readonly initialWandCharges?: number
}

/**
 * `Weapon.upgrade(true)` / `Armor.upgrade(true)` / `Wand.upgrade()` /
 * `Ring.upgrade()` / `MissileWeapon.upgrade()`. `preserveAffix` is
 * `WndReforge`'s good-enchant/glyph branch; the plain branch never removes a
 * ported affix because the port has no curse-infusion enchantments.
 */
export function applyBlacksmithUpgrade(
	item: ItemState,
	definition: BlacksmithUpgradeDefinition,
	rng: GeneratorRandom,
	options: { readonly preserveAffix?: boolean } = {},
): ItemState {
	const level = item.level + 1
	const components = item.components.map(component => {
		if (component.typeId === 'content:seal-attachment' && component.data.level === 0) {
			return Object.freeze({ ...component, data: Object.freeze({ ...component.data, level: 1 }) as JsonObject })
		}
		if (component.typeId === 'content:missile') {
			return Object.freeze({
				...component,
				data: Object.freeze({
					...component.data,
					durability: 100,
					extraThrownLeft: false,
				}) as JsonObject,
			})
		}
		return component
	})
	let cursed = item.cursed
	let charges = item.charges
	if (definition.category === 'wand') {
		const cap = (definition.initialWandCharges ?? 0) + level
		charges = Math.min((item.charges ?? 0) + 1, cap)
		// `Wand.upgrade()` always consumes Random.Int(3) and only clears the curse
		// on zero; otherwise the cursed flag is unchanged.
		if (rng.Int(3) === 0) cursed = false
	} else if (definition.category === 'ring') {
		// `Ring.upgrade()` always consumes Random.Int(3), same curse branch.
		if (rng.Int(3) === 0) cursed = false
	} else {
		// Weapon/Armor/MissileWeapon.upgrade() clear the curse unconditionally
		// (thrown weapons only keep a curse enchantment, which the port lacks).
		cursed = false
	}
	if (options.preserveAffix === false) {
		// Plain upgrade: the port keeps good affixes (no curse-infusion pool).
	}
	return Object.freeze({
		...item,
		level,
		cursed,
		...(charges === undefined ? {} : { charges }),
		components: Object.freeze(components),
	})
}

/* -------------------------------------------------------------------------- */
/* Quest state machine                                                       */
/* -------------------------------------------------------------------------- */

export type BlacksmithInteractKind =
	| 'not-spawned'
	| 'silent'
	| 'intro'
	| 'reminder'
	| 'delivery-prompt'
	| 'reward-window'
	| 'get-lost'

export interface BlacksmithInteractOutcome {
	readonly kind: BlacksmithInteractKind
	readonly state: BlacksmithQuestSnapshot
	readonly introPages?: readonly BlacksmithDialogue[]
	readonly reminder?: BlacksmithDialogue
	readonly delivery?: BlacksmithDialogue
	readonly window?: BlacksmithWindowState
	/** The pickaxe handed over on the intro (state.pickaxe becomes null). */
	readonly pickaxe?: ItemState
}

export interface BlacksmithCompleteOutcome {
	readonly favor: number
	readonly darkGoldQuantity: number
	readonly darkGoldFavor: number
	readonly bossBonus: number
	readonly freePickaxe: boolean
	readonly scoreDelta: number
	readonly state: BlacksmithQuestSnapshot
}

export interface BlacksmithRewardGenerationOutcome {
	readonly generated: boolean
	readonly gaps: readonly GeneratorGap[]
	readonly rewards: readonly ItemState[]
	readonly enchant: BlacksmithStoredAffix | null
	readonly glyph: BlacksmithStoredAffix | null
}

export interface BlacksmithClaimOutcome {
	readonly reward: ItemState
	readonly enchant: BlacksmithStoredAffix | null
	readonly glyph: BlacksmithStoredAffix | null
	readonly state: BlacksmithQuestSnapshot
}

export interface BlacksmithReforgeOutcome {
	readonly cost: number
	readonly upgraded: ItemState
	readonly destroyed: ItemState
	readonly sealLevel: number | null
	readonly state: BlacksmithQuestSnapshot
}

interface BlacksmithStateData {
	spawned: boolean
	type: BlacksmithQuestType | null
	given: boolean
	started: boolean
	bossBeaten: boolean
	completed: boolean
	favor: number
	pickaxe: ItemState | null
	freePickaxe: boolean
	reforges: number
	hardens: number
	upgrades: number
	smiths: number
	smithRewards: readonly ItemState[] | null
	rewardsRolled: boolean
	smithEnchant: BlacksmithStoredAffix | null
	smithGlyph: BlacksmithStoredAffix | null
}

export class BlacksmithQuest {
	readonly deps: BlacksmithQuestDependencies
	private state: BlacksmithStateData

	constructor(deps: BlacksmithQuestDependencies, options: { save?: BlacksmithQuestSave } = {}) {
		this.deps = deps
		if (options.save) {
			if (!isBlacksmithQuestSave(options.save)) {
				throw new BlacksmithError('invalid-save', 'Malformed Blacksmith quest save')
			}
			const save = options.save
			this.state = {
				spawned: save.spawned,
				type: save.type ?? null,
				given: save.given ?? false,
				started: save.started ?? false,
				bossBeaten: save.bossBeaten ?? false,
				completed: save.completed ?? false,
				favor: save.favor ?? 0,
				pickaxe: save.pickaxe ?? null,
				freePickaxe: save.freePickaxe ?? false,
				reforges: save.reforges ?? 0,
				hardens: save.hardens ?? 0,
				upgrades: save.upgrades ?? 0,
				smiths: save.smiths ?? 0,
				smithRewards: save.smithRewards ?? null,
				rewardsRolled: save.rewardsRolled ?? (save.smithRewards !== null && save.smithRewards !== undefined),
				smithEnchant: affixFromSave(save.smithEnchant ?? null, ENCHANTMENT_AFFIX_POOL),
				smithGlyph: affixFromSave(save.smithGlyph ?? null, GLYPH_AFFIX_POOL),
			}
		} else {
			this.state = {
				spawned: false,
				type: null,
				given: false,
				started: false,
				bossBeaten: false,
				completed: false,
				favor: 0,
				pickaxe: null,
				freePickaxe: false,
				reforges: 0,
				hardens: 0,
				upgrades: 0,
				smiths: 0,
				smithRewards: null,
				rewardsRolled: false,
				smithEnchant: null,
				smithGlyph: null,
			}
		}
	}

	/** `Blacksmith.Quest.spawn`: type roll + initial quest state (no player state). */
	spawnRoom(): { readonly roomAdded: boolean; readonly type: BlacksmithQuestType } {
		if (this.state.spawned && this.state.type !== null) {
			return { roomAdded: false, type: this.state.type }
		}
		const type = blacksmithQuestTypeForRoll(this.deps.rng.Int(2))
		this.state = {
			spawned: true,
			type,
			given: false,
			started: false,
			bossBeaten: false,
			completed: false,
			favor: 0,
			pickaxe: null,
			freePickaxe: false,
			reforges: 0,
			hardens: 0,
			upgrades: 0,
			smiths: 0,
			smithRewards: null,
			rewardsRolled: false,
			smithEnchant: null,
			smithGlyph: null,
		}
		return { roomAdded: true, type }
	}

	get type(): BlacksmithQuestType | null { return this.state.type }
	get favor(): number { return this.state.favor }
	get smithRewards(): readonly ItemState[] | null { return this.state.smithRewards }

	snapshot(): BlacksmithQuestSnapshot {
		const stage: BlacksmithQuestStage = !this.state.spawned ? 'unspawned'
			: !this.state.given ? 'awaiting-quest'
				: !this.state.completed ? 'quest-given'
					: this.rewardsAvailable() ? 'completed'
						: 'reward-unavailable'
		return Object.freeze({
			spawned: this.state.spawned,
			type: this.state.type,
			given: this.state.given,
			started: this.state.started,
			bossBeaten: this.state.bossBeaten,
			completed: this.state.completed,
			favor: this.state.favor,
			freePickaxe: this.state.freePickaxe,
			reforges: this.state.reforges,
			hardens: this.state.hardens,
			upgrades: this.state.upgrades,
			smiths: this.state.smiths,
			pickaxe: this.state.pickaxe,
			smithRewards: this.state.smithRewards,
			smithEnchant: this.state.smithEnchant,
			smithGlyph: this.state.smithGlyph,
			stage,
			rewardsAvailable: this.rewardsAvailable(),
		})
	}

	save(): BlacksmithQuestSave {
		return Object.freeze({
			schema: BLACKSMITH_QUEST_SCHEMA,
			version: BLACKSMITH_QUEST_VERSION,
			spawned: this.state.spawned,
			...(this.state.spawned ? {
				type: this.state.type ?? undefined,
				given: this.state.given,
				started: this.state.started,
				bossBeaten: this.state.bossBeaten,
				completed: this.state.completed,
				favor: this.state.favor,
				pickaxe: this.state.pickaxe,
				freePickaxe: this.state.freePickaxe,
				reforges: this.state.reforges,
				hardens: this.state.hardens,
				upgrades: this.state.upgrades,
				smiths: this.state.smiths,
				smithRewards: this.state.smithRewards,
				rewardsRolled: this.state.rewardsRolled,
				smithEnchant: this.state.smithEnchant,
				smithGlyph: this.state.smithGlyph,
			} : {}),
		})
	}

	/** `Blacksmith.Quest.rewardsAvailable()`. */
	rewardsAvailable(): boolean {
		return this.state.favor > 0
			|| (this.state.smithRewards != null && this.state.smiths > 0)
			|| (this.state.pickaxe != null && this.state.freePickaxe)
	}

	/** `Blacksmith.interact(hero)`. */
	interact(context: {
		readonly isHero: boolean
		readonly heroClass?: BlacksmithHeroClass
		readonly carriedDarkGold: number
	}): BlacksmithInteractOutcome {
		if (!this.state.spawned) {
			return Object.freeze({ kind: 'not-spawned' as const, state: this.snapshot() })
		}
		if (!context.isHero) {
			return Object.freeze({ kind: 'silent' as const, state: this.snapshot() })
		}
		const type = this.state.type
		if (type === null) throw new BlacksmithError('invalid-state', 'Blacksmith quest type is missing')
		if (!this.state.given) {
			this.state.given = true
			this.state.completed = false
			const pickaxe = this.state.pickaxe ?? this.deps.createItem('item:pickaxe', this.deps.nextItemId(), this.deps.location, 1, {
				identified: true, levelKnown: true, cursedKnown: true,
			})
			this.state.pickaxe = null
			const pages = blacksmithIntroDialoguePages(type, context.heroClass ?? 'warrior')
			return Object.freeze({
				kind: 'intro' as const,
				state: this.snapshot(),
				introPages: pages,
				pickaxe,
			})
		}
		if (!this.state.completed) {
			if (context.carriedDarkGold >= 1) {
				return Object.freeze({
					kind: 'delivery-prompt' as const,
					state: this.snapshot(),
					delivery: blacksmithDeliveryWarning(context.carriedDarkGold, type, this.state.bossBeaten),
				})
			}
			return Object.freeze({
				kind: 'reminder' as const,
				state: this.snapshot(),
				reminder: blacksmithReminderDialogue(type),
			})
		}
		if (this.rewardsAvailable()) {
			return Object.freeze({
				kind: 'reward-window' as const,
				state: this.snapshot(),
				window: this.windowState(),
			})
		}
		return Object.freeze({ kind: 'get-lost' as const, state: this.snapshot(), reminder: blacksmithGetLostDialogue() })
	}

	windowState(): BlacksmithWindowState {
		return blacksmithWindowState({
			favor: this.state.favor,
			freePickaxe: this.state.freePickaxe,
			reforges: this.state.reforges,
			hardens: this.state.hardens,
			upgrades: this.state.upgrades,
			hasPickaxe: this.state.pickaxe !== null,
		})
	}

	/**
	 * `Blacksmith.Quest.complete()`: the engine has already removed the DarkGold
	 * and the pickaxe from the hero's belongings. `pickaxe` keeps its upgraded
	 * state and is stored for the later re-purchase.
	 */
	complete(input: { readonly darkGoldQuantity: number; readonly pickaxe: ItemState | null }): BlacksmithCompleteOutcome {
		if (!this.state.spawned) throw new BlacksmithError('not-spawned', 'Blacksmith quest is not spawned')
		if (!this.state.given) throw new BlacksmithError('invalid-state', 'Blacksmith quest was never given')
		if (this.state.completed) throw new BlacksmithError('already-completed', 'Blacksmith quest is already complete')
		const quantity = Math.max(0, Math.trunc(input.darkGoldQuantity))
		const darkGoldFavor = Math.min(2000, quantity * 50)
		const bossBonus = this.state.bossBeaten ? 1000 : 0
		const favor = darkGoldFavor + bossBonus
		this.state.completed = true
		this.state.started = true
		this.state.favor = favor
		this.state.pickaxe = input.pickaxe
		if (favor >= 2500) this.state.freePickaxe = true
		return Object.freeze({
			favor,
			darkGoldQuantity: quantity,
			darkGoldFavor,
			bossBonus,
			freePickaxe: this.state.freePickaxe,
			scoreDelta: favor,
			state: this.snapshot(),
		})
	}

	/**
	 * `Blacksmith.Quest.generateRewards(useDecks)`.
	 *
	 * Two weapons of different classes, one missile weapon and one armor, all
	 * reset to the same rolled reward level (30/45/20/5 for +0..+3), then a
	 * 30% * ParchmentScrap enchant/glyph roll. Missing factories are reported,
	 * never substituted.
	 */
	ensureRewards(): BlacksmithRewardGenerationOutcome {
		if (this.state.rewardsRolled) {
			return Object.freeze({
				generated: false,
				gaps: Object.freeze([]),
				rewards: this.state.smithRewards ?? Object.freeze([]),
				enchant: this.state.smithEnchant,
				glyph: this.state.smithGlyph,
			})
		}
		return this.generateRewards(true)
	}

	generateRewards(useDecks: boolean): BlacksmithRewardGenerationOutcome {
		const generator = this.deps.generatorFactory({ rng: this.deps.rng, depth: this.deps.depth })
		const gaps: GeneratorGap[] = []
		const collect = (result: GeneratorItemResult<ItemState> | null): ItemState | null => {
			if (result === null) return null
			for (const gap of result.gaps) gaps.push(gap)
			if (result.item === null) {
				gaps.push(Object.freeze({
					kind: 'missing-item-factory',
					upstreamClass: result.requestedClass,
					contentId: null, suggestedContentId: null, category: result.category, tier: result.tier,
					streamImpact: result.streamExact ? 'none' : 'item-draws-skipped',
					note: `Blacksmith reward generation produced no item for ${result.requestedClass}; no substitute reward is used.`,
				}))
				return null
			}
			return result.item as ItemState
		}
		const resultA = generator.randomWeapon(3, useDecks)
		let resultB = generator.randomWeapon(3, useDecks)
		const itemA = collect(resultA)
		let itemB = collect(resultB)
		let guard = 0
		while (itemA !== null && itemB !== null && itemA.typeId === itemB.typeId) {
			if (++guard > 1000) throw new BlacksmithError('reward-generation-failed', 'Blacksmith duplicate-weapon reroll did not converge')
			// `Generator.undoDrop(i)` restores the discarded duplicate's deck slot.
			if (useDecks) generator.undoDrop(resultB.upstreamClass)
			resultB = generator.randomWeapon(3, useDecks)
			itemB = collect(resultB)
		}
		// The upstream loop removes slot 0/1 only; a null slot is a content gap.
		const rewards: ItemState[] = []
		for (const item of [itemA, itemB, collect(generator.randomMissile(3, useDecks)), collect(generator.randomArmor(3))]) {
			if (item !== null) rewards.push(item)
		}

		// 30%:+0, 45%:+1, 20%:+2, 5%:+3
		const itemLevelRoll = this.deps.rng.Float()
		const rewardLevel = itemLevelRoll < Math.fround(0.3) ? 0
			: itemLevelRoll < Math.fround(0.75) ? 1
				: itemLevelRoll < Math.fround(0.95) ? 2
					: 3
		const finalized = rewards.map(item => prepareRewardItem(item, rewardLevel))

		// `Weapon.Enchantment.random()` + `Armor.Glyph.random()` first, so the
		// outcome does not change the number of RNG rolls.
		const enchant = rollStoredAffix(this.deps.rng, ENCHANTMENT_AFFIX_POOL)
		const glyph = rollStoredAffix(this.deps.rng, GLYPH_AFFIX_POOL)
		const enchantRoll = this.deps.rng.Float()
		const multiplier = parchmentScrapMultipliers(this.deps.parchmentScrapLevel ?? -1).enchant
		const threshold = Math.fround(Math.fround(0.3) * multiplier)
		const keep = !(enchantRoll > threshold)

		this.state.smithRewards = Object.freeze(finalized)
		this.state.rewardsRolled = true
		this.state.smithEnchant = keep ? enchant : null
		this.state.smithGlyph = keep ? glyph : null
		return Object.freeze({
			generated: true,
			gaps: Object.freeze(gaps),
			rewards: this.state.smithRewards,
			enchant: this.state.smithEnchant,
			glyph: this.state.smithGlyph,
		})
	}

	/** `WndBlacksmith` pickaxe button confirm. */
	buyPickaxe(): { readonly cost: number; readonly pickaxe: ItemState; readonly state: BlacksmithQuestSnapshot } {
		if (!this.state.completed) throw new BlacksmithError('not-completed', 'The Blacksmith quest is not complete')
		const cost = blacksmithPickaxeCost(this.state.freePickaxe)
		const pickaxe = this.state.pickaxe
		if (pickaxe === null) throw new BlacksmithError('no-pickaxe', 'The Blacksmith no longer has the pickaxe')
		if (this.state.favor < cost) throw new BlacksmithError('not-enough-favor', 'Not enough favor for the pickaxe')
		this.state.favor -= cost
		this.state.pickaxe = null
		return Object.freeze({ cost, pickaxe, state: this.snapshot() })
	}

	/** `WndReforge` confirm: the weaker item is destroyed to upgrade the stronger. */
	reforge(first: ItemState, second: ItemState, definitions: {
		readonly first: BlacksmithUpgradeDefinition
		readonly second: BlacksmithUpgradeDefinition
	}): BlacksmithReforgeOutcome {
		if (!this.state.completed) throw new BlacksmithError('not-completed', 'The Blacksmith quest is not complete')
		if (first.id === second.id) throw new BlacksmithError('reforge-unavailable', 'Cannot reforge an item with itself')
		if (first.typeId !== second.typeId) throw new BlacksmithError('reforge-mismatch', 'Both items must be the same type')
		if (!first.identified || first.cursed || !second.identified || second.cursed) {
			throw new BlacksmithError('reforge-unavailable', 'The Blacksmith only reworks identified, uncursed items')
		}
		const cost = blacksmithReforgeCost(this.state.reforges)
		if (this.state.favor < cost) throw new BlacksmithError('not-enough-favor', 'Not enough favor to reforge')
		const stronger = first.level >= second.level ? first : second
		const destroyed = stronger.id === first.id ? second : first
		const strongerDefinition = stronger.id === first.id ? definitions.first : definitions.second
		const seal = destroyed.components.find(component => component.typeId === 'content:seal-attachment')
		const sealLevel = seal ? Number(seal.data.level ?? 0) : null
		const upgraded = applyBlacksmithUpgrade(stronger, strongerDefinition, this.deps.rng, {
			preserveAffix: blacksmithHasGoodAffix(stronger) !== null,
		})
		this.state.favor -= cost
		this.state.reforges += 1
		return Object.freeze({ cost, upgraded, destroyed, sealLevel, state: this.snapshot() })
	}

	/** `HardenSelector.onSelect` / `UpgradeSelector.onSelect` costs. */
	harden(item: ItemState): { readonly cost: number; readonly item: ItemState; readonly state: BlacksmithQuestSnapshot } {
		if (!this.state.completed) throw new BlacksmithError('not-completed', 'The Blacksmith quest is not complete')
		const cost = blacksmithHardenCost(this.state.hardens)
		if (this.state.favor < cost) throw new BlacksmithError('not-enough-favor', 'Not enough favor to harden')
		const components = item.components.map(component => {
			if (component.typeId === 'content:weapon') {
				return Object.freeze({ ...component, data: Object.freeze({ ...component.data, enchantHardened: true }) as JsonObject })
			}
			if (component.typeId === 'content:armor') {
				return Object.freeze({ ...component, data: Object.freeze({ ...component.data, glyphHardened: true }) as JsonObject })
			}
			return component
		})
		this.state.favor -= cost
		this.state.hardens += 1
		return Object.freeze({
			cost,
			item: Object.freeze({ ...item, components: Object.freeze(components) }),
			state: this.snapshot(),
		})
	}

	upgrade(item: ItemState, definition: BlacksmithUpgradeDefinition): { readonly cost: number; readonly item: ItemState; readonly state: BlacksmithQuestSnapshot } {
		if (!this.state.completed) throw new BlacksmithError('not-completed', 'The Blacksmith quest is not complete')
		if (item.level >= 2) throw new BlacksmithError('invalid-state', 'Only items below +2 can be upgraded')
		const cost = blacksmithUpgradeCost(this.state.upgrades)
		if (this.state.favor < cost) throw new BlacksmithError('not-enough-favor', 'Not enough favor to upgrade')
		const upgraded = applyBlacksmithUpgrade(item, definition, this.deps.rng, { preserveAffix: false })
		this.state.favor -= cost
		this.state.upgrades += 1
		return Object.freeze({ cost, item: upgraded, state: this.snapshot() })
	}

	/** `WndSmith` confirm button. */
	claimSmithReward(index: number): BlacksmithClaimOutcome {
		if (!this.state.completed) throw new BlacksmithError('not-completed', 'The Blacksmith quest is not complete')
		const rewards = this.state.smithRewards
		if (rewards === null || this.state.smiths < 1) throw new BlacksmithError('reward-unavailable', 'No smith reward is pending')
		if (!Number.isSafeInteger(index) || index < 0 || index >= rewards.length) {
			throw new BlacksmithError('reward-unavailable', 'Unknown smith reward')
		}
		const reward = rewards[index] as ItemState
		const enchant = this.state.smithEnchant
		const glyph = this.state.smithGlyph
		this.state.smithRewards = null
		this.state.smithEnchant = null
		this.state.smithGlyph = null
		return Object.freeze({ reward, enchant, glyph, state: this.snapshot() })
	}

	/** `WndBlacksmith` smith button confirm: spend 2000 favor and roll rewards. */
	beginSmith(): { readonly cost: number; readonly rewards: readonly ItemState[]; readonly gaps: readonly GeneratorGap[]; readonly state: BlacksmithQuestSnapshot } {
		if (!this.state.completed) throw new BlacksmithError('not-completed', 'The Blacksmith quest is not complete')
		if (this.state.favor < BLACKSMITH_SMITH_COST) throw new BlacksmithError('not-enough-favor', 'Not enough favor to smith')
		this.state.favor -= BLACKSMITH_SMITH_COST
		this.state.smiths += 1
		const rolled = this.ensureRewards()
		// `WndSmith` regenerates only when the stored list is missing or empty.
		const rewards = rolled.rewards.length > 0 ? rolled.rewards : this.generateRewards(false).rewards
		if (rewards.length === 0) {
			throw new BlacksmithError('reward-generation-failed', 'The Blacksmith could not produce any reward item')
		}
		return Object.freeze({ cost: BLACKSMITH_SMITH_COST, rewards, gaps: rolled.gaps, state: this.snapshot() })
	}

	/** `WndBlacksmith` cash out confirm. */
	cashOut(): { readonly gold: number; readonly state: BlacksmithQuestSnapshot } {
		if (this.state.favor <= 0) throw new BlacksmithError('no-favor', 'No favor to cash out')
		const gold = this.state.favor
		this.state.favor = 0
		return Object.freeze({ gold, state: this.snapshot() })
	}

	/** Marks `Quest.started()` (upstream: entering the mine). */
	start(): void {
		this.state.started = true
	}
}
