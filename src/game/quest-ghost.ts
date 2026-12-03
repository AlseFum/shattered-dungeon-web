/*
 * Shattered Dungeon Web — standalone Sad Ghost quest state machine.
 *
 * Derived from the pinned upstream commit:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/actors/mobs/npcs/Ghost.java
 *     (Ghost + Ghost.Quest, including Wandering, act, interact and Bundle fields)
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/windows/WndSadGhost.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/windows/WndQuest.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/SewerLevel.java
 *     (createMobs -> Ghost.Quest.spawn, playLevelMusic -> active())
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/Generator.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/weapon/Weapon.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/armor/Armor.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/armor/{Leather,Mail,Scale,Plate}Armor.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/trinkets/ParchmentScrap.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/Level.java
 *     (randomRespawnCell, randomDestination, openSpace flag build)
 *
 * Scope
 * -----
 * This module owns the complete non-UI Sad Ghost quest:
 *   - the sewer spawn roll and depth -> quest type mapping,
 *   - the ghost actor placement descriptor and wandering/act rules,
 *   - armor tier + weapon category + item level + enchant/glyph rolls,
 *   - quest progress (given/processed/completed/active-at-depth),
 *   - reward selection/cancel/pickup-or-drop,
 *   - the exact Bundle-equivalent versioned save contract,
 *   - dialogue/window data for WndQuest and WndSadGhost.
 *
 * Randomness and item creation are injected, never synthesized:
 *   - `rng` is the run's GeneratorRandom (GameRandom satisfies it).
 *   - `generatorFactory` must return the run's existing ItemGenerator (or an
 *     equivalent real generator). It is called only after a successful ghost
 *     placement, exactly at the upstream `Generator.random(wepTiers[tier-1])`
 *     call. A new ItemGenerator fullReset in production would be a different
 *     RNG stream and is therefore the caller's mistake, not hidden here.
 *   - `createItem` is the real content factory used for the direct
 *     `new LeatherArmor()` etc. There is no fallback weapon/armor when a content
 *     id or factory is missing; a gap is returned instead.
 *   - Enchantment/Glyph rolls use this module's copy of the upstream
 *     `Enchantment.random()` / `Glyph.random()` draw order and the canonical
 *     pools exported by item-generator-equipment.ts.
 *
 * Integration split: generation.ts owns the first half of `Quest.spawn` (the
 * `Int(5 - depth)` roll and the `room.random()` placement loop, before
 * `createRegularMobs`). The engine then calls `spawn(depth, { preplacedCell })`
 * on first ghost interaction, which runs the reward half on the same
 * GeneratorRandom. `GHOST_QUEST_GAPS` records the resulting deviations.
 *
 * The module never imports the engine, generation, bootstrap, Vue, DOM or
 * canvas, and it does not register content. Gaps explicitly identify where the
 * current engine/generation must still be wired.
 */

import type {
	ActorId,
	Cell,
	ContentId,
	Depth,
	ItemId,
	ItemLocation,
	ItemState,
	JsonObject,
	LevelId,
} from './contracts'
import { CONTENT_CODEC_IDS } from './content'
import { ITEM_IDS } from './content-ids'
import {
	GENERATOR_WEAPON_TIERS,
	type GeneratorCategory,
	type GeneratorGap,
	type GeneratorItemResult,
	type GeneratorRandom,
} from './item-generator'
import {
	ENCHANTMENT_AFFIX_POOL,
	GLYPH_AFFIX_POOL,
	parchmentScrapMultipliers,
	type EquipmentAffixPool,
	type EquipmentAffixRoll,
} from './item-generator-equipment'
import {
	GHOST_QUEST_MOB_GAPS,
	GHOST_QUEST_MOB_HOOKS,
	GHOST_QUEST_MOB_SPECS,
	type GhostQuestEnemyType,
	type GhostQuestMobClass,
	type GhostQuestMobGap,
	type GhostQuestMobHook,
	type GhostQuestMobLoot,
	type GhostQuestMobSpec,
} from './quest-ghost-mobs'

export const GHOST_QUEST_SCHEMA = 'shattered-dungeon-web/quest-ghost' as const
export const GHOST_QUEST_VERSION = 1 as const

export type GhostQuestType = GhostQuestEnemyType

/** Exactly the three SewerLevel depths that call `Ghost.Quest.spawn`. */
export const GHOST_QUEST_SPAWN_DEPTHS = Object.freeze([2, 3, 4] as const)

/**
 * `Ghost.Quest.spawn`: `Random.Int(5 - Dungeon.depth) == 0`.
 * The call site only exists on SewerLevel (depths 2-4), so depths outside that
 * range return 0 here instead of pretending depth 5+ has a valid quest type.
 */
export function ghostQuestSpawnProbability(depth: number): number {
	if (!Number.isSafeInteger(depth) || depth < 2 || depth > 4) return 0
	return 1 / (5 - depth)
}

export function isGhostQuestSpawnDepth(depth: number): boolean {
	return depth === 2 || depth === 3 || depth === 4
}

/** `Quest.type = Dungeon.depth - 1`: 2 -> FetidRat, 3 -> GnollTrickster, 4 -> GreatCrab. */
export function ghostQuestTypeForDepth(depth: number): GhostQuestType {
	if (depth !== 2 && depth !== 3 && depth !== 4) {
		throw new RangeError(`Sad Ghost quests only spawn on depths 2-4, received ${depth}`)
	}
	return (depth - 1) as GhostQuestType
}

/** `Random.chances(new float[]{0, 0, 10, 6, 3, 1})`, indexed by armor/weapon tier. */
export const GHOST_QUEST_TIER_WEIGHTS = Object.freeze([0, 0, 10, 6, 3, 1] as const)

/** Armor tier index -> the direct upstream constructor Ghost.Quest.spawn uses. */
export const GHOST_QUEST_ARMOR_BY_TIER: Readonly<Record<number, { readonly upstreamClass: string; readonly typeId: ContentId }>> =
	Object.freeze({
		2: Object.freeze({ upstreamClass: 'LeatherArmor', typeId: ITEM_IDS.leatherArmor }),
		3: Object.freeze({ upstreamClass: 'MailArmor', typeId: ITEM_IDS.mailArmor }),
		4: Object.freeze({ upstreamClass: 'ScaleArmor', typeId: ITEM_IDS.scaleArmor }),
		5: Object.freeze({ upstreamClass: 'PlateArmor', typeId: ITEM_IDS.plateArmor }),
	})

/** Armor tier index -> `Generator.wepTiers[tier - 1]`. */
export function ghostQuestWeaponCategory(tier: number): GeneratorCategory {
	if (!Number.isInteger(tier) || tier < 2 || tier > 5) {
		throw new RangeError(`Sad Ghost weapon tier must be 2-5, received ${tier}`)
	}
	return GENERATOR_WEAPON_TIERS[tier - 1]!
}

/** `Quest.spawn` item level: 50% +0, 30% +1, 15% +2, 5% +3. */
export function ghostQuestItemLevel(roll: number): 0 | 1 | 2 | 3 {
	if (!Number.isFinite(roll) || roll < 0 || roll >= 1) {
		throw new RangeError(`Sad Ghost item level roll must be in [0, 1), received ${roll}`)
	}
	if (roll < 0.5) return 0
	if (roll < 0.8) return 1
	if (roll < 0.95) return 2
	return 3
}

/** `0.2f * ParchmentScrap.enchantChanceMultiplier()` with Java float32 rounding. */
export function ghostQuestEnchantKeepThreshold(parchmentScrapLevel: number): number {
	const multiplier = parchmentScrapMultipliers(parchmentScrapLevel).enchant
	return Math.fround(Math.fround(0.2) * Math.fround(multiplier))
}

/* -------------------------------------------------------------------------- */
/* Enemies, names, dialogue                                                   */
/* -------------------------------------------------------------------------- */

export interface GhostQuestEnemyInfo {
	readonly type: GhostQuestType
	readonly upstreamClass: GhostQuestMobClass
	readonly nameKey: string
	readonly displayName: string
	readonly introKey: string
	readonly reminderKey: string
	readonly rewardTitleKey: string
	readonly rewardTitle: string
	readonly rewardMessageKey: string
	readonly rewardMessage: string
}

const GHOST_MESSAGES = Object.freeze({
	ghostNameKey: 'actors.mobs.npcs.ghost.name',
	ghostName: '悲伤幽灵',
	ratIntroKey: 'actors.mobs.npcs.ghost.rat_1',
	ratIntro: '你好，%s……曾经我像你一样——既强大又自信……但我被一只邪恶的野兽杀死了……在我完成我的复仇之前……我不能离开这个地方……杀死_腐臭老鼠_，就是它夺走了我的生命……\n\n它就在这层……四处散播污秽……_小心它身边的臭云以及它带有腐蚀性的撕咬，它产生的腐蚀黏液可溶于水……_',
	ratReminderKey: 'actors.mobs.npcs.ghost.rat_2',
	ratReminder: '请帮助我……杀了那只令人憎恶的东西……\n\n_在水附近与它战斗……别吸入它发出的臭气……_',
	gnollIntroKey: 'actors.mobs.npcs.ghost.gnoll_1',
	gnollIntro: '你好，%s……曾经我像你一样——既强大又自信……但我被一位狡猾的敌人杀死了……在我完成我的复仇之前……我不能离开这个地方……杀死_豺狼诡术师_，就是它夺走了我的生命……\n\n它与其他豺狼不同……它会隐藏自己并使用投掷武器……_小心它的毒飞镖和火飞镖，尽可能以近战为主……_',
	gnollReminderKey: 'actors.mobs.npcs.ghost.gnoll_2',
	gnollReminder: '请帮助我……杀了那位狡诈的家伙……\n\n_别让它打到你……离它越近越好……_',
	crabIntroKey: 'actors.mobs.npcs.ghost.crab_1',
	crabIntro: '你好，%s……曾经我像你一样——既强大又自信……但我被一只古老的生物杀死了……在我完成我的复仇之前……我不能离开这个地方……杀死_巨钳螃蟹_，就是它夺走了我的生命……\n\n它经历了无数岁月的洗礼……长了一只巨大的蟹钳和非常厚重的蟹壳……_注意它的蟹钳，你必须偷袭这只巨蟹，否则它会用钳子格挡你的攻击……_',
	crabReminderKey: 'actors.mobs.npcs.ghost.crab_2',
	crabReminder: '请帮助我……杀了那只难缠的甲壳类……\n\n_如果你的攻击太明显……它就会挡住你所有的攻击……_',
	findMeKey: 'actors.mobs.npcs.ghost.find_me',
	findMe: '谢谢你……来找我吧……',
	rewardTitleRatKey: 'windows.wndsadghost.rat_title',
	rewardTitleRat: '击败腐臭老鼠',
	rewardTitleGnollKey: 'windows.wndsadghost.gnoll_title',
	rewardTitleGnoll: '击败豺狼诡术师',
	rewardTitleCrabKey: 'windows.wndsadghost.crab_title',
	rewardTitleCrab: '击败巨钳螃蟹',
	rewardRatKey: 'windows.wndsadghost.rat',
	rewardRat: '谢谢你，那只可怕的老鼠被杀之后，我才终于能够安息……究竟是多么扭曲的魔法才能创造出如此肮脏的生物……',
	rewardGnollKey: 'windows.wndsadghost.gnoll',
	rewardGnoll: '谢谢你，那位狡诈的豺狼人被杀死之后，我才终于能够安息……究竟是多么扭曲的魔法才能让它如此聪慧……',
	rewardCrabKey: 'windows.wndsadghost.crab',
	rewardCrab: '谢谢你，那只巨大的螃蟹被杀之后，我才终于能够安息……究竟是多么扭曲的魔法才能让它如此长寿……',
	giveItemKey: 'windows.wndsadghost.give_item',
	giveItem: '请从这些东西之中拿一件吧，现在对我来说都没用了……也许它们在你的旅程里能起到作用……\n\n对了，在这个地下城里还有一样物品，对我来说非常珍贵……如果你能……找到我的……玫瑰……',
	confirmKey: 'windows.wndsadghost.confirm',
	confirm: '确定',
	cancelKey: 'windows.wndsadghost.cancel',
	cancel: '取消',
	farewellKey: 'windows.wndsadghost.farewell',
	farewell: '一路顺风，冒险家！',
})

export const GHOST_QUEST_ENEMY_INFO: Readonly<Record<GhostQuestType, GhostQuestEnemyInfo>> = Object.freeze({
	1: Object.freeze({
		type: 1,
		upstreamClass: 'FetidRat',
		nameKey: 'actors.mobs.fetidrat.name',
		displayName: '腐臭老鼠',
		introKey: GHOST_MESSAGES.ratIntroKey,
		reminderKey: GHOST_MESSAGES.ratReminderKey,
		rewardTitleKey: GHOST_MESSAGES.rewardTitleRatKey,
		rewardTitle: GHOST_MESSAGES.rewardTitleRat,
		rewardMessageKey: GHOST_MESSAGES.rewardRatKey,
		rewardMessage: GHOST_MESSAGES.rewardRat,
	}),
	2: Object.freeze({
		type: 2,
		upstreamClass: 'GnollTrickster',
		nameKey: 'actors.mobs.gnolltrickster.name',
		displayName: '豺狼诡术师',
		introKey: GHOST_MESSAGES.gnollIntroKey,
		reminderKey: GHOST_MESSAGES.gnollReminderKey,
		rewardTitleKey: GHOST_MESSAGES.rewardTitleGnollKey,
		rewardTitle: GHOST_MESSAGES.rewardTitleGnoll,
		rewardMessageKey: GHOST_MESSAGES.rewardGnollKey,
		rewardMessage: GHOST_MESSAGES.rewardGnoll,
	}),
	3: Object.freeze({
		type: 3,
		upstreamClass: 'GreatCrab',
		nameKey: 'actors.mobs.greatcrab.name',
		displayName: '巨钳螃蟹',
		introKey: GHOST_MESSAGES.crabIntroKey,
		reminderKey: GHOST_MESSAGES.crabReminderKey,
		rewardTitleKey: GHOST_MESSAGES.rewardTitleCrabKey,
		rewardTitle: GHOST_MESSAGES.rewardTitleCrab,
		rewardMessageKey: GHOST_MESSAGES.rewardCrabKey,
		rewardMessage: GHOST_MESSAGES.rewardCrab,
	}),
})

export function ghostQuestEnemyInfo(type: number): GhostQuestEnemyInfo {
	if (type !== 1 && type !== 2 && type !== 3) {
		throw new RangeError(`Unknown Sad Ghost quest type ${type}`)
	}
	return GHOST_QUEST_ENEMY_INFO[type]
}

export interface GhostQuestDialogueText {
	readonly key: string
	readonly text: string
}

export interface GhostQuestDialogue {
	readonly titleKey: string
	readonly title: string
	readonly textKey: string
	readonly text: string
}

/** `Messages.titleCase(hero.name())` for the English name path; other scripts only capitalize. */
export function ghostQuestTitleCase(name: string): string {
	const noCaps = new Set(['a', 'an', 'and', 'of', 'by', 'to', 'the', 'x', 'for'])
	let result = ''
	for (const word of name.split(/(?<=\s)/u)) {
		const trimmed = word.trim().toLowerCase().replace(/[:0-9]/g, '')
		result += noCaps.has(trimmed) ? word : word.slice(0, 1).toUpperCase() + word.slice(1)
	}
	return result.slice(0, 1).toUpperCase() + result.slice(1)
}

function introText(type: GhostQuestType): string {
	switch (type) {
		case 1: return GHOST_MESSAGES.ratIntro
		case 2: return GHOST_MESSAGES.gnollIntro
		case 3: return GHOST_MESSAGES.crabIntro
	}
	return GHOST_MESSAGES.ratIntro
}

function reminderText(type: GhostQuestType): string {
	switch (type) {
		case 1: return GHOST_MESSAGES.ratReminder
		case 2: return GHOST_MESSAGES.gnollReminder
		case 3: return GHOST_MESSAGES.crabReminder
	}
	return GHOST_MESSAGES.ratReminder
}

export function ghostQuestIntroDialogue(type: GhostQuestType, heroName: string): GhostQuestDialogue {
	return Object.freeze({
		titleKey: GHOST_MESSAGES.ghostNameKey,
		title: GHOST_MESSAGES.ghostName,
		textKey: ghostQuestEnemyInfo(type).introKey,
		text: introText(type).replace('%s', ghostQuestTitleCase(heroName)),
	})
}

export function ghostQuestReminderDialogue(type: GhostQuestType): GhostQuestDialogue {
	return Object.freeze({
		titleKey: GHOST_MESSAGES.ghostNameKey,
		title: GHOST_MESSAGES.ghostName,
		textKey: ghostQuestEnemyInfo(type).reminderKey,
		text: reminderText(type),
	})
}

export interface GhostQuestRewardDialogue {
	readonly titleKey: string
	readonly title: string
	readonly messageKey: string
	readonly message: string
	readonly giveItemKey: string
	readonly giveItem: string
	readonly confirmKey: string
	readonly confirm: string
	readonly cancelKey: string
	readonly cancel: string
}

export function ghostQuestRewardDialogue(type: GhostQuestType): GhostQuestRewardDialogue {
	const info = ghostQuestEnemyInfo(type)
	return Object.freeze({
		titleKey: info.rewardTitleKey,
		title: info.rewardTitle,
		messageKey: info.rewardMessageKey,
		message: `${info.rewardMessage}\n\n${GHOST_MESSAGES.giveItem}`,
		giveItemKey: GHOST_MESSAGES.giveItemKey,
		giveItem: GHOST_MESSAGES.giveItem,
		confirmKey: GHOST_MESSAGES.confirmKey,
		confirm: GHOST_MESSAGES.confirm,
		cancelKey: GHOST_MESSAGES.cancelKey,
		cancel: GHOST_MESSAGES.cancel,
	})
}

export const GHOST_QUEST_FIND_ME_MESSAGE: GhostQuestDialogueText = Object.freeze({
	key: GHOST_MESSAGES.findMeKey,
	text: GHOST_MESSAGES.findMe,
})

export const GHOST_QUEST_FAREWELL: GhostQuestDialogueText = Object.freeze({
	key: GHOST_MESSAGES.farewellKey,
	text: GHOST_MESSAGES.farewell,
})

/* -------------------------------------------------------------------------- */
/* Ghost actor                                                               */
/* -------------------------------------------------------------------------- */

export const GHOST_SUGGESTED_CONTENT_ID = 'mob:sad-ghost' as const
export const GHOST_LANDMARK = 'GHOST' as const
export const GHOST_UPSTREAM_CLASS = 'Ghost' as const

export interface GhostActorSpawn {
	readonly upstreamClass: typeof GHOST_UPSTREAM_CLASS
	readonly suggestedContentId: typeof GHOST_SUGGESTED_CONTENT_ID
	readonly cell: Cell
	readonly flying: true
	readonly speed: 0.5
	readonly ai: 'wandering'
	readonly alignment: 'neutral'
	readonly properties: readonly ['LARGE']
	readonly defenseSkill: 'infinite-evasion'
	readonly chooseEnemy: null
	readonly immuneToDamage: true
	readonly immuneToBuffs: true
	readonly resets: true
	readonly wandersAvoidingHeapsAndExit: true
	readonly landmark: typeof GHOST_LANDMARK
	readonly source: 'actors/mobs/npcs/Ghost.java'
}

export function ghostActorSpawn(cell: Cell): GhostActorSpawn {
	return Object.freeze({
		upstreamClass: GHOST_UPSTREAM_CLASS,
		suggestedContentId: GHOST_SUGGESTED_CONTENT_ID,
		cell,
		flying: true as const,
		speed: 0.5 as const,
		ai: 'wandering' as const,
		alignment: 'neutral' as const,
		properties: Object.freeze(['LARGE'] as const),
		defenseSkill: 'infinite-evasion' as const,
		chooseEnemy: null,
		immuneToDamage: true as const,
		immuneToBuffs: true as const,
		resets: true as const,
		wandersAvoidingHeapsAndExit: true as const,
		landmark: GHOST_LANDMARK,
		source: 'actors/mobs/npcs/Ghost.java' as const,
	})
}

/**
 * Ghost.Wandering.randomDestination: if the base destination is a heap cell or
 * the level exit, return -1 (the base Wandering then re-rolls next turn).
 */
export function ghostWanderingDestination(input: {
	readonly baseDestination: Cell
	readonly heapAtDestination: boolean
	readonly exitCell: Cell
}): Cell {
	if (input.heapAtDestination || input.baseDestination === input.exitCell) return -1
	return input.baseDestination
}

export interface GhostActResult {
	readonly dies: boolean
	readonly removeLandmark: boolean
	readonly endsTurn: true
	readonly reason: 'ascension-challenge' | 'normal'
}

/** Ghost.act: an AscensionChallenge kill removes the GHOST landmark and ends the turn. */
export function ghostAct(hasAscensionChallenge: boolean): GhostActResult {
	return Object.freeze({
		dies: hasAscensionChallenge,
		removeLandmark: hasAscensionChallenge,
		endsTurn: true as const,
		reason: hasAscensionChallenge ? 'ascension-challenge' as const : 'normal' as const,
	})
}

/* -------------------------------------------------------------------------- */
/* Placement helpers usable by generation/engine                             */
/* -------------------------------------------------------------------------- */

export interface GhostQuestOpenSpaceMap {
	readonly width: number
	readonly height: number
	readonly solid: readonly boolean[]
}

/**
 * `Level.buildFlagMaps()` openSpace computation. A cell is open when it is not
 * solid and some cardinal neighbour is non-solid and the next two CIRCLE8
 * cells (the corner) are also non-solid. Upstream does not break on a solid
 * cardinal, so a later cardinal can still make the cell open.
 */
export function ghostQuestOpenSpace(map: GhostQuestOpenSpaceMap): readonly boolean[] {
	const { width, height, solid } = map
	if (!Number.isSafeInteger(width) || width <= 0 || !Number.isSafeInteger(height) || height <= 0) {
		throw new RangeError('openSpace map dimensions must be positive integers')
	}
	if (!Array.isArray(solid) || solid.length !== width * height) {
		throw new RangeError('openSpace map solid length must equal width*height')
	}
	// CIRCLE8 order: (-1,-1), (-1,0), (-1,+1), (0,+1), (+1,+1), (+1,0), (+1,-1), (0,-1).
	const offsets: readonly (readonly [number, number])[] = [
		[-1, -1], [-1, 0], [-1, 1], [0, 1], [1, 1], [1, 0], [1, -1], [0, -1],
	]
	const openSpace: boolean[] = new Array(width * height).fill(false)
	const solidAt = (x: number, y: number): boolean => (
		x < 0 || y < 0 || x >= width || y >= height
		|| solid[x + y * width] === true
	)
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const cell = x + y * width
			if (solidAt(x, y)) continue
			for (let j = 1; j < offsets.length; j += 2) {
				const [cx, cy] = offsets[j]!
				if (solidAt(x + cx, y + cy)) continue
				const [nx, ny] = offsets[(j + 1) % 8]!
				const [mx, my] = offsets[(j + 2) % 8]!
				if (!solidAt(x + nx, y + ny) && !solidAt(x + mx, y + my)) {
					openSpace[cell] = true
					break
				}
			}
		}
	}
	return Object.freeze(openSpace)
}

export interface GhostQuestRoomRect {
	readonly left: number
	readonly top: number
	readonly right: number
	readonly bottom: number
}

export interface GhostQuestRoomCellInput {
	readonly rng: GeneratorRandom
	readonly room: GhostQuestRoomRect
	readonly width: number
	readonly solid: readonly boolean[]
	readonly openSpace: readonly boolean[]
	readonly exitCell: Cell
	/** Safety only; upstream loops without a limit. */
	readonly maxAttempts?: number
}

export interface GhostQuestRoomCellResult {
	readonly cell: Cell
	readonly attempts: number
}

/**
 * `do { ghost.pos = level.pointToCell(room.random()); } while (ghost.pos == -1
 * || level.solid[ghost.pos] || !level.openSpace[ghost.pos] || ghost.pos ==
 * level.exit())` with Room.random(1)'s two IntRange draws.
 */
export function ghostQuestRoomCell(input: GhostQuestRoomCellInput): GhostQuestRoomCellResult {
	const maxAttempts = input.maxAttempts ?? 1000
	if (!Number.isSafeInteger(maxAttempts) || maxAttempts <= 0) throw new RangeError('maxAttempts must be a positive integer')
	const innerWidth = input.room.right - input.room.left - 1
	const innerHeight = input.room.bottom - input.room.top - 1
	for (let attempt = 1; attempt <= maxAttempts; attempt++) {
		const x = input.room.left + 1 + input.rng.Int(innerWidth)
		const y = input.room.top + 1 + input.rng.Int(innerHeight)
		const cell = x + y * input.width
		if (cell < 0 || cell >= input.solid.length) continue
		if (input.solid[cell] || !input.openSpace[cell] || cell === input.exitCell) continue
		return Object.freeze({ cell, attempts: attempt })
	}
	throw new RangeError(`Sad Ghost room placement exhausted ${maxAttempts} attempts`)
}

export interface GhostQuestRespawnCellInput {
	readonly rng: GeneratorRandom
	readonly length: number
	readonly heroFov: readonly boolean[]
	readonly passable: readonly boolean[]
	/** `Level.openSpace`; only read when large is true. */
	readonly openSpace: readonly boolean[]
	readonly occupied?: ReadonlySet<Cell> | ((cell: Cell) => boolean)
	readonly large?: boolean
	readonly maxAttempts?: number
}

/**
 * `Level.randomRespawnCell(Char)`: at most 30 Random.Int(length) draws, then
 * reject hero FOV, unwalkable cells, LARGE cells without openSpace and occupied
 * cells. Returns -1 on exhaustion. Used for the quest boss placement from
 * Ghost.interact.
 */
export function ghostQuestRandomRespawnCell(input: GhostQuestRespawnCellInput): Cell {
	const maxAttempts = input.maxAttempts ?? 30
	if (!Number.isSafeInteger(maxAttempts) || maxAttempts <= 0) throw new RangeError('maxAttempts must be a positive integer')
	const occupiedSet = typeof input.occupied === 'function' ? null : input.occupied
	const occupied = typeof input.occupied === 'function'
		? input.occupied
		: (cell: Cell) => occupiedSet?.has(cell) ?? false
	for (let attempt = 1; attempt <= maxAttempts; attempt++) {
		const cell = input.rng.Int(input.length)
		if (input.heroFov[cell] || !input.passable[cell] || (input.large === true && !input.openSpace[cell]) || occupied(cell)) continue
		return cell
	}
	return -1
}

/* -------------------------------------------------------------------------- */
/* Gaps and hooks                                                            */
/* -------------------------------------------------------------------------- */

export type GhostQuestGapArea =
	| 'content'
	| 'engine'
	| 'generation'
	| 'reward'
	| 'persistence'
	| 'ui'
	| 'score'
	| 'placement'
	| 'dependency'

export type GhostQuestGapSeverity = 'blocker' | 'partial' | 'info'

export interface GhostQuestGap {
	readonly code: string
	readonly area: GhostQuestGapArea
	readonly severity: GhostQuestGapSeverity
	readonly detail: string
}

export const GHOST_QUEST_GAPS: readonly GhostQuestGap[] = Object.freeze([
	Object.freeze({
		code: 'reward-rolls-run-on-first-interaction', area: 'generation', severity: 'partial',
		detail: 'SewerLevel.createMobs (generation.ts) owns only the Int(5-depth) roll and the room.random() placement loop. The armor/weapon tier rolls, item level, enchant/glyph rolls and the keep roll run on the first ghost talk, because the web item generator belongs to the engine run, not to map generation. Both halves use the supplied GeneratorRandom in upstream order.',
	}),
	Object.freeze({
		code: 'reward-generator-deck-state-is-quest-owned', area: 'reward', severity: 'partial',
		detail: 'A normal run has no live floor-loot Generator (item drops are a playtest layer). The engine therefore builds one real ItemGenerator with the run RNG and the equipment factory registry for the ghost reward. Its fullReset draw happens at quest initialization instead of Dungeon.init, so weapon tier decks start from the default probabilities.',
	}),
	Object.freeze({
		code: 'no-quest-score-state', area: 'score', severity: 'partial',
		detail: 'The +1000 process() score is written to the ghost quest codec and Statistics.questScores[0]; the -50/-100 mob penalties are handled by their combat hooks.',
	}),
	Object.freeze({
		code: 'no-landmark-state', area: 'engine', severity: 'partial',
		detail: 'Notes.Landmark.GHOST and Notes.remove have no journal model; Ghost quest hooks return the landmark id for a future registry.',
	}),
	Object.freeze({
		code: 'no-window-renderer', area: 'ui', severity: 'partial',
		detail: 'WndQuest/WndSadGhost structure is returned as data. The engine exposes the intro/reminder as npc-talk log entries and the reward choice through the confirmation selection request; no Vue window renders the item buttons or confirm/cancel yet.',
	}),
	Object.freeze({
		code: 'ghost-boss-procs-not-dispatched', area: 'engine', severity: 'partial',
		detail: 'FetidRat Ooze/StenchGas, GnollTrickster projectile/combo effects and GreatCrab wand blocking stay unimplemented (see GHOST_QUEST_MOB_GAPS); the quest enemies fight with generic melee AI.',
	}),
	Object.freeze({
		code: 'ghost-passive-not-wandering', area: 'engine', severity: 'partial',
		detail: 'Ghost.Wandering heap/exit avoidance needs a neutral-NPC wander loop the engine does not have, so the registered Ghost is PASSIVE (it still talks, and quest state is unaffected).',
	}),
	Object.freeze({
		code: 'parchment-scrap-absent', area: 'dependency', severity: 'info',
		detail: 'No trinket state exists, so ParchmentScrap.enchantChanceMultiplier is read as level -1 (multiplier 1, threshold 0.2).',
	}),
	Object.freeze({
		code: 'reward-items-use-placeholder-location', area: 'persistence', severity: 'info',
		detail: 'Quest reward items need some ItemLocation before selection. The injected location is persisted verbatim; selectReward replaces it with inventory/heap.',
	}),
	Object.freeze({
		code: 'open-space-not-exported-by-generation', area: 'generation', severity: 'info',
		detail: 'GeneratedLevel exposes solid but not openSpace. ghostQuestOpenSpace() recomputes the upstream flag from width/height/solid for the spawn and boss placement helpers.',
	}),
	Object.freeze({
		code: 'music-sound-log-side-effects', area: 'engine', severity: 'info',
		detail: 'Ghost sounds, music fade-out/restore and Screen.show calls are returned as cues/message keys only; the engine emits log entries instead.',
	}),
])

export interface GhostQuestHook {
	readonly id: string
	readonly upstream: string
	readonly moduleFunction: string
	readonly requiredIntegration: string
}

export const GHOST_QUEST_HOOKS: readonly GhostQuestHook[] = Object.freeze([
	Object.freeze({ id: 'sewer-create-mobs', upstream: 'SewerLevel.createMobs -> Ghost.Quest.spawn', moduleFunction: 'generation.ts sewerGhostQuestSpawn', requiredIntegration: 'wired: generation.ts runs Int(5-depth) + room.random() placement before createRegularMobs' }),
	Object.freeze({ id: 'ghost-add', upstream: 'level.mobs.add(ghost)', moduleFunction: 'GhostQuest.spawn (ghost descriptor)', requiredIntegration: 'wired: content-ids/content-mobs register mob:sad-ghost and bootstrap creates the neutral NPC' }),
	Object.freeze({ id: 'ghost-wandering', upstream: 'Ghost.Wandering.randomDestination', moduleFunction: 'ghostWanderingDestination', requiredIntegration: 'not wired: the engine has no neutral-NPC wander loop; the Ghost is PASSIVE' }),
	Object.freeze({ id: 'ghost-act', upstream: 'Ghost.act', moduleFunction: 'ghostAct', requiredIntegration: 'AscensionChallenge buff, death and Notes.remove' }),
	Object.freeze({ id: 'ghost-interact', upstream: 'Ghost.interact', moduleFunction: 'GhostQuest.interact', requiredIntegration: 'wired: engine.talk ghost branch spawns the boss, stores stage and opens the reward request' }),
	Object.freeze({ id: 'ghost-defense-speed', upstream: 'Ghost.defenseSkill/speed/chooseEnemy', moduleFunction: 'ghostActorSpawn', requiredIntegration: 'wired: content-mobs uses defenseSkill 1_000_000 and speed 0.5; chooseEnemy=null is subsumed by passive AI' }),
	Object.freeze({ id: 'ghost-immunities', upstream: 'Ghost.damage/add/reset', moduleFunction: 'ghostActorSpawn', requiredIntegration: 'partial: only the INFINITE_EVASION stat is modelled; damage/add overrides are not dispatched' }),
	Object.freeze({ id: 'quest-spawn', upstream: 'Ghost.Quest.spawn', moduleFunction: 'GhostQuest.spawn', requiredIntegration: 'wired: preplacedCell runs the reward half on first talk (see reward-rolls-run-on-first-interaction)' }),
	Object.freeze({ id: 'quest-process', upstream: 'Ghost.Quest.process', moduleFunction: 'GhostQuest.process', requiredIntegration: 'wired: engine.die routes quest-enemy death to the owning ghost; +1000 is stored in the quest codec' }),
	Object.freeze({ id: 'quest-active', upstream: 'Ghost.Quest.active / SewerLevel.playLevelMusic', moduleFunction: 'GhostQuest.activeAt', requiredIntegration: 'music selection hook (not wired)' }),
	Object.freeze({ id: 'quest-complete', upstream: 'Ghost.Quest.complete / WndSadGhost.selectReward', moduleFunction: 'GhostQuest.selectReward', requiredIntegration: 'wired: engine selection claim moves the real reward item into inventory/heap and removes the ghost' }),
	Object.freeze({ id: 'quest-save', upstream: 'Ghost.Quest.storeInBundle/restoreFromBundle', moduleFunction: 'GhostQuest.save/restore', requiredIntegration: 'wired: quest:sad-ghost codec on the Ghost mob and quest:ghost-enemy on the boss' }),
	Object.freeze({ id: 'quest-score', upstream: 'Statistics.questScores[0]', moduleFunction: 'GhostQuest.process / quest-ghost-mobs', requiredIntegration: 'wired: process() writes Statistics.questScores[0]; rankings read it via ranking-facts' }),
	Object.freeze({ id: 'quest-notes', upstream: 'Notes.Landmark.GHOST', moduleFunction: 'ghostActorSpawn / outcomes', requiredIntegration: 'journal landmark model' }),
	Object.freeze({ id: 'wnd-quest', upstream: 'WndQuest', moduleFunction: 'ghostQuestIntroDialogue/ghostQuestReminderDialogue', requiredIntegration: 'window renderer' }),
	Object.freeze({ id: 'wnd-sad-ghost', upstream: 'WndSadGhost + RewardWindow', moduleFunction: 'ghostQuestRewardDialogue/interact/selectReward/cancelReward', requiredIntegration: 'item buttons, confirm/cancel window, pickup/drop' }),
	Object.freeze({ id: 'parchment-scrap', upstream: 'ParchmentScrap.enchantChanceMultiplier', moduleFunction: 'ghostQuestEnchantKeepThreshold', requiredIntegration: 'live trinket level injection' }),
	Object.freeze({ id: 'boss-respawn-cell', upstream: 'Level.randomRespawnCell(Ghost)', moduleFunction: 'ghostQuestRandomRespawnCell', requiredIntegration: 'occupancy/FOV/openSpace provider' }),
	Object.freeze({ id: 'ghost-room-cell', upstream: 'Room.random + Level.pointToCell validity loop', moduleFunction: 'ghostQuestRoomCell', requiredIntegration: 'exit room rect provider' }),
])

export function describeGhostQuestIntegration(): {
	readonly hooks: readonly GhostQuestHook[]
	readonly mobHooks: readonly GhostQuestMobHook[]
	readonly gaps: readonly GhostQuestGap[]
	readonly mobGaps: readonly GhostQuestMobGap[]
} {
	return Object.freeze({
		hooks: GHOST_QUEST_HOOKS,
		mobHooks: GHOST_QUEST_MOB_HOOKS,
		gaps: GHOST_QUEST_GAPS,
		mobGaps: GHOST_QUEST_MOB_GAPS,
	})
}

/* -------------------------------------------------------------------------- */
/* Save contract                                                             */
/* -------------------------------------------------------------------------- */

export interface GhostQuestSave {
	readonly schema: typeof GHOST_QUEST_SCHEMA
	readonly version: typeof GHOST_QUEST_VERSION
	readonly spawned: boolean
	readonly type?: GhostQuestType
	readonly given?: boolean
	readonly processed?: boolean
	readonly depth?: number
	readonly weapon?: ItemState | null
	readonly armor?: ItemState | null
	readonly enchant?: EquipmentAffixRoll | null
	readonly glyph?: EquipmentAffixRoll | null
}

export type GhostQuestStage =
	| 'unspawned'
	| 'awaiting-quest'
	| 'quest-given'
	| 'ready-for-reward'
	| 'completed'

export interface GhostQuestSnapshot {
	readonly spawned: boolean
	readonly type: GhostQuestType | null
	readonly given: boolean
	readonly processed: boolean
	readonly depth: number
	readonly weapon: ItemState | null
	readonly armor: ItemState | null
	readonly enchant: EquipmentAffixRoll | null
	readonly glyph: EquipmentAffixRoll | null
	readonly stage: GhostQuestStage
	readonly landmark: typeof GHOST_LANDMARK
}

/* -------------------------------------------------------------------------- */
/* Dependency injection                                                      */
/* -------------------------------------------------------------------------- */

export type GhostQuestRandom = GeneratorRandom

export interface GhostQuestCreateItemOptions {
	readonly level?: number
	readonly cursed?: boolean
	readonly identified?: boolean
	readonly levelKnown?: boolean
	readonly cursedKnown?: boolean
}

export interface GhostQuestItemGenerator {
	random(category: GeneratorCategory): GeneratorItemResult<ItemState>
}

export interface GhostQuestGeneratorFactoryContext {
	readonly rng: GhostQuestRandom
	readonly depth: number
}

export type GhostQuestGeneratorFactory = (
	context: GhostQuestGeneratorFactoryContext,
) => GhostQuestItemGenerator

export interface GhostQuestDependencies {
	readonly rng: GhostQuestRandom
	/**
	 * Return the run's live ItemGenerator (deck state intact). It may create the
	 * generator lazily only when the caller intentionally owns a separate test
	 * stream; production must not call ItemGenerator.fullReset here.
	 */
	readonly generatorFactory: GhostQuestGeneratorFactory
	readonly createItem: (
		typeId: ContentId,
		id: ItemId,
		location: ItemLocation,
		quantity: number,
		options?: GhostQuestCreateItemOptions,
	) => ItemState
	readonly nextItemId: () => ItemId
	readonly location: ItemLocation | (() => ItemLocation)
	readonly randomRoomCell: () => Cell
	/** Must implement solid/openSpace/exit validation; -1 must be rejected. */
	readonly isGhostCellValid: (cell: Cell) => boolean
	/** `Level.randomRespawnCell(ghost)`. Returns -1 when no cell is available. */
	readonly randomRespawnCell: () => Cell
	/** -1 when ParchmentScrap is absent; a function is re-read on every spawn. */
	readonly parchmentScrapLevel?: number | (() => number)
	/** Safety bound for the upstream unlimited room-placement loop. Default 1000. */
	readonly maxSpawnPlacementAttempts?: number
}

/* -------------------------------------------------------------------------- */
/* Errors                                                                    */
/* -------------------------------------------------------------------------- */

export type GhostQuestErrorCode =
	| 'missing-dependency'
	| 'spawn-placement-exhausted'
	| 'invalid-depth'
	| 'invalid-tier-roll'
	| 'invalid-item-level-roll'
	| 'invalid-save'
	| 'incompatible-version'
	| 'invalid-reward-state'
	| 'reward-generation-failed'
	| 'reward-armor-creation-failed'

export class GhostQuestError extends Error {
	readonly code: GhostQuestErrorCode

	constructor(code: GhostQuestErrorCode, message: string) {
		super(message)
		this.name = 'GhostQuestError'
		this.code = code
	}
}

/* -------------------------------------------------------------------------- */
/* Outcome types                                                             */
/* -------------------------------------------------------------------------- */

export interface GhostQuestSpawnOptions {
	/**
	 * The caller already ran the `Int(5 - depth)` roll and the `room.random()`
	 * placement loop (generation.ts SewerLevel.createMobs hook). Skips both and
	 * runs only the reward half of `Quest.spawn`.
	 */
	readonly preplacedCell?: Cell
}

export interface GhostQuestSpawnOutcome {
	readonly spawned: boolean
	readonly reason: 'placed' | 'already-spawned' | 'depth-outside-sewer' | 'chance-failed'
	readonly ghost: GhostActorSpawn | null
	readonly placementAttempts: number
	readonly generatorCategory: GeneratorCategory | null
	readonly state: GhostQuestSnapshot
	readonly gaps: readonly GhostQuestGap[]
}

export interface GhostQuestBossSpawn {
	readonly type: GhostQuestType
	readonly upstreamClass: GhostQuestMobClass
	readonly suggestedContentId: `mob:${string}`
	readonly cell: Cell
	readonly spec: GhostQuestMobSpec
	readonly source: 'actors/mobs/npcs/Ghost.java'
}

export interface GhostQuestRewardOption {
	readonly slot: 'weapon' | 'armor'
	readonly item: ItemState
}

export type GhostQuestInteractKind =
	| 'not-spawned'
	| 'npc-swap'
	| 'boss-placement-failed'
	| 'quest-dialogue'
	| 'quest-reminder'
	| 'reward-window'
	| 'silent'

export interface GhostQuestInteractContext {
	readonly isHero: boolean
	/** `Messages.titleCase(Dungeon.hero.name())`; only used by the intro. */
	readonly heroName?: string
}

export interface GhostQuestInteractOutcome {
	readonly kind: GhostQuestInteractKind
	readonly dialogue: GhostQuestDialogue | null
	readonly rewardDialogue: GhostQuestRewardDialogue | null
	readonly boss: GhostQuestBossSpawn | null
	readonly rewardOptions: readonly GhostQuestRewardOption[]
	readonly cancel: 'allowed' | 'not-applicable'
	readonly state: GhostQuestSnapshot
	readonly gaps: readonly GhostQuestGap[]
}

export interface GhostQuestProcessOutcome {
	readonly processed: boolean
	readonly scoreDelta: number
	readonly message: GhostQuestDialogueText | null
	readonly sound: 'ghost' | null
	readonly restoreLevelMusic: boolean
	readonly state: GhostQuestSnapshot
	readonly gaps: readonly GhostQuestGap[]
}

export interface GhostQuestRewardSelectionContext {
	readonly slot: 'weapon' | 'armor'
	readonly heroId: ActorId
	readonly levelId: LevelId
	readonly ghostCell: Cell
	/** `Item.doPickUp(hero)` result. Default true. */
	readonly canPickUp?: (item: ItemState) => boolean
}

export interface GhostQuestRewardSelectionOutcome {
	readonly selected: boolean
	readonly reason: 'selected' | 'no-reward-window' | 'slot-empty'
	readonly item: ItemState | null
	readonly farewell: GhostQuestDialogueText | null
	readonly ghostDies: boolean
	readonly removeLandmark: boolean
	readonly scoreDelta: number
	readonly state: GhostQuestSnapshot
	readonly gaps: readonly GhostQuestGap[]
}

export interface GhostQuestCancelOutcome {
	readonly cancelled: boolean
	readonly reason: 'cancelled' | 'no-reward-window'
	readonly state: GhostQuestSnapshot
	readonly gaps: readonly GhostQuestGap[]
}

/* -------------------------------------------------------------------------- */
/* Internal state/helpers                                                    */
/* -------------------------------------------------------------------------- */

interface MutableGhostQuestState {
	spawned: boolean
	type: GhostQuestType | 0
	given: boolean
	processed: boolean
	depth: number
	weapon: ItemState | null
	armor: ItemState | null
	enchant: EquipmentAffixRoll | null
	glyph: EquipmentAffixRoll | null
}

function initialState(): MutableGhostQuestState {
	return {
		spawned: false,
		type: 0,
		given: false,
		processed: false,
		depth: 0,
		weapon: null,
		armor: null,
		enchant: null,
		glyph: null,
	}
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isItemStateLike(value: unknown): value is ItemState {
	if (!isRecord(value)) return false
	return typeof value.id === 'string'
		&& typeof value.typeId === 'string'
		&& Number.isSafeInteger(value.quantity)
		&& Number.isSafeInteger(value.level)
		&& typeof value.levelKnown === 'boolean'
		&& typeof value.cursed === 'boolean'
		&& typeof value.cursedKnown === 'boolean'
		&& typeof value.identified === 'boolean'
		&& isRecord(value.location)
		&& Array.isArray(value.components)
}

function cloneItem(item: ItemState): ItemState {
	const components = item.components.map(component => Object.freeze({
		...component,
		data: cloneJsonObject(component.data),
	}))
	return Object.freeze({
		...item,
		location: Object.freeze({ ...item.location }),
		components: Object.freeze(components),
	})
}

function cloneJsonValue(value: unknown): unknown {
	if (Array.isArray(value)) return Object.freeze(value.map(cloneJsonValue))
	if (isRecord(value)) return cloneJsonObject(value)
	return value
}

function cloneJsonObject(value: Readonly<Record<string, unknown>>): JsonObject {
	const data: { [key: string]: unknown } = {}
	for (const [key, entry] of Object.entries(value)) data[key] = cloneJsonValue(entry)
	return Object.freeze(data) as JsonObject
}

function cloneAffix(affix: EquipmentAffixRoll | null): EquipmentAffixRoll | null {
	return affix === null ? null : Object.freeze({ ...affix })
}

function resolveLocation(dependency: GhostQuestDependencies): ItemLocation {
	return typeof dependency.location === 'function' ? dependency.location() : dependency.location
}

function readParchmentScrapLevel(dependency: GhostQuestDependencies): number {
	const value = dependency.parchmentScrapLevel
	const level = typeof value === 'function' ? value() : value ?? -1
	if (!Number.isSafeInteger(level) || level < -1) {
		throw new GhostQuestError('missing-dependency', 'parchmentScrapLevel must be -1 or a non-negative integer')
	}
	return level
}

function requireDependency(
	dependency: GhostQuestDependencies,
	key: keyof GhostQuestDependencies,
): void {
	const value = dependency[key]
	if (value === undefined || value === null) {
		throw new GhostQuestError('missing-dependency', `GhostQuestDependencies.${key} is required`)
	}
}

function validateDependencies(dependency: GhostQuestDependencies): void {
	if (!isRecord(dependency)) {
		throw new GhostQuestError('missing-dependency', 'GhostQuestDependencies object is required')
	}
	for (const key of [
		'rng',
		'generatorFactory',
		'createItem',
		'nextItemId',
		'location',
		'randomRoomCell',
		'isGhostCellValid',
		'randomRespawnCell',
	] as const) {
		requireDependency(dependency, key)
	}
	if (typeof dependency.rng !== 'object') {
		throw new GhostQuestError('missing-dependency', 'GhostQuestDependencies.rng must be a GeneratorRandom')
	}
	if (typeof dependency.generatorFactory !== 'function') {
		throw new GhostQuestError('missing-dependency', 'GhostQuestDependencies.generatorFactory must be a function')
	}
	if (typeof dependency.createItem !== 'function') {
		throw new GhostQuestError('missing-dependency', 'GhostQuestDependencies.createItem must be a function')
	}
	if (typeof dependency.nextItemId !== 'function') {
		throw new GhostQuestError('missing-dependency', 'GhostQuestDependencies.nextItemId must be a function')
	}
	if (typeof dependency.randomRoomCell !== 'function') {
		throw new GhostQuestError('missing-dependency', 'GhostQuestDependencies.randomRoomCell must be a function')
	}
	if (typeof dependency.isGhostCellValid !== 'function') {
		throw new GhostQuestError('missing-dependency', 'GhostQuestDependencies.isGhostCellValid must be a function')
	}
	if (typeof dependency.randomRespawnCell !== 'function') {
		throw new GhostQuestError('missing-dependency', 'GhostQuestDependencies.randomRespawnCell must be a function')
	}
	const maxAttempts = dependency.maxSpawnPlacementAttempts ?? 1000
	if (!Number.isSafeInteger(maxAttempts) || maxAttempts <= 0) {
		throw new GhostQuestError('missing-dependency', 'maxSpawnPlacementAttempts must be a positive integer')
	}
}

/* -------------------------------------------------------------------------- */
/* Affix rolls / item normalization                                          */
/* -------------------------------------------------------------------------- */

function rolledAffix(definition: EquipmentAffixRoll): EquipmentAffixRoll {
	return Object.freeze({
		affixId: definition.affixId,
		upstreamClass: definition.upstreamClass,
		kind: definition.kind,
		tier: definition.tier,
		curse: definition.curse,
		typeChance: definition.typeChance,
		chance: definition.chance,
		runtimeSupported: definition.runtimeSupported,
		runtimeId: definition.runtimeId,
		runtimeNote: definition.runtimeNote,
	})
}

function rollPoolAffix(rng: GeneratorRandom, pool: EquipmentAffixPool): EquipmentAffixRoll {
	const tierIndex = rng.chances(pool.typeWeights)
	const tiers = [pool.common, pool.uncommon, pool.rare] as const
	const members = tiers[tierIndex]
	if (members === undefined) {
		throw new GhostQuestError('invalid-tier-roll', `${pool.kind} chances(${pool.typeWeights.join(',')}) returned ${tierIndex}`)
	}
	const index = rng.Int(members.length)
	const definition = members[index]
	if (definition === undefined) {
		throw new GhostQuestError('invalid-tier-roll', `${pool.kind}.${pool.kind} Int(${members.length}) returned ${index}`)
	}
	return rolledAffix(definition)
}

function stripWeaponState(item: ItemState, level: number): ItemState {
	const components = item.components.map(component => {
		if (component.typeId !== CONTENT_CODEC_IDS.weapon) return component
		const data: { [key: string]: unknown } = { ...component.data }
		for (const key of [
			'equipmentAffixId',
			'equipmentAffixClass',
			'equipmentAffixTier',
			'equipmentAffixRuntimeSupported',
			'equipmentAffixRuntimeId',
		]) delete data[key]
		data.enchantment = null
		data.enchantHardened = false
		data.curseInfusionBonus = false
		data.masteryPotionBonus = false
		data.augment = 'none'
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

function stripArmorState(item: ItemState, level: number): ItemState {
	const components = item.components.map(component => {
		if (component.typeId !== CONTENT_CODEC_IDS.armor) return component
		const data: { [key: string]: unknown } = { ...component.data }
		for (const key of [
			'equipmentAffixId',
			'equipmentAffixClass',
			'equipmentAffixTier',
			'equipmentAffixRuntimeSupported',
			'equipmentAffixRuntimeId',
		]) delete data[key]
		data.glyph = null
		data.glyphHardened = false
		data.curseInfusionBonus = false
		data.masteryPotionBonus = false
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

function applyRewardAffix(
	item: ItemState,
	slot: 'weapon' | 'armor',
	affix: EquipmentAffixRoll | null,
): ItemState {
	if (affix === null) return item
	const typeId = slot === 'weapon' ? CONTENT_CODEC_IDS.weapon : CONTENT_CODEC_IDS.armor
	const field = slot === 'weapon' ? 'enchantment' : 'glyph'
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

/** `WndSadGhost.selectReward`'s `reward.identify(false)` after the affix is applied. */
function withRewardState(item: ItemState): ItemState {
	return Object.freeze({
		...item,
		identified: true,
		levelKnown: true,
		cursedKnown: true,
	})
}

function parseAffix(value: unknown, expectedKind: 'enchantment' | 'glyph'): EquipmentAffixRoll | null {
	if (value === null || value === undefined) return null
	if (!isRecord(value)) {
		throw new GhostQuestError('invalid-save', `Invalid saved ${expectedKind}`)
	}
	const pools = expectedKind === 'enchantment' ? [ENCHANTMENT_AFFIX_POOL] : [GLYPH_AFFIX_POOL]
	const all = pools[0]!.all
	const upstreamClass = value.upstreamClass
	const definition = typeof upstreamClass === 'string'
		? all.find(entry => entry.upstreamClass === upstreamClass)
		: undefined
	if (definition === undefined || definition.kind !== expectedKind) {
		throw new GhostQuestError('invalid-save', `Unknown saved ${expectedKind} class`)
	}
	return rolledAffix(definition)
}

function parseItem(value: unknown, label: string): ItemState | null {
	if (value === null || value === undefined) return null
	if (!isItemStateLike(value)) throw new GhostQuestError('invalid-save', `Invalid saved ${label}`)
	return cloneItem(value)
}

function mapGeneratorGap(gap: GeneratorGap): GhostQuestGap {
	return Object.freeze({
		code: `generator-${gap.kind}`,
		area: 'reward',
		severity: 'blocker',
		detail: `${gap.upstreamClass}: ${gap.note}`,
	})
}

/* -------------------------------------------------------------------------- */
/* GhostQuest                                                               */
/* -------------------------------------------------------------------------- */

export class GhostQuest {
	private readonly dependency: GhostQuestDependencies
	private state: MutableGhostQuestState

	constructor(dependency: GhostQuestDependencies, options: { readonly save?: unknown } = {}) {
		validateDependencies(dependency)
		this.dependency = dependency
		this.state = initialState()
		if (options.save !== undefined) this.restore(options.save)
	}

	get rng(): GhostQuestRandom {
		return this.dependency.rng
	}

	snapshot(): GhostQuestSnapshot {
		return Object.freeze({
			spawned: this.state.spawned,
			type: this.state.type === 0 ? null : this.state.type,
			given: this.state.given,
			processed: this.state.processed,
			depth: this.state.depth,
			weapon: this.state.weapon === null ? null : cloneItem(this.state.weapon),
			armor: this.state.armor === null ? null : cloneItem(this.state.armor),
			enchant: cloneAffix(this.state.enchant),
			glyph: cloneAffix(this.state.glyph),
			stage: this.stage(),
			landmark: GHOST_LANDMARK,
		})
	}

	stage(): GhostQuestStage {
		if (!this.state.spawned) return 'unspawned'
		if (!this.state.given) return 'awaiting-quest'
		if (!this.state.processed) return 'quest-given'
		if (this.state.weapon !== null || this.state.armor !== null) return 'ready-for-reward'
		return 'completed'
	}

	/**
	 * `Ghost.Quest.spawn(SewerLevel, roomExit)` exactly for depths 2-4. Returns
	 * no-spawn outcomes instead of inventing a type outside the sewer quest.
	 *
	 * `options.preplacedCell` is the split integration used by this port:
	 * `SewerLevel.createMobs` (generation.ts) already rolled `Int(5 - depth)` and
	 * ran the `room.random()` placement loop, so the second half of upstream
	 * `spawn` (tiers, item level, enchant/glyph, keep roll, item creation) runs
	 * on first ghost interaction. Passing the cell skips the chance roll and the
	 * placement loop without re-drawing either.
	 */
	spawn(depth: number, options: GhostQuestSpawnOptions = {}): GhostQuestSpawnOutcome {
		if (this.state.spawned) {
			return this.spawnOutcome(false, 'already-spawned', null, 0, null, [], this.snapshot())
		}
		if (!isGhostQuestSpawnDepth(depth)) {
			return this.spawnOutcome(false, 'depth-outside-sewer', null, 0, null, [Object.freeze({
				code: 'spawn-depth-outside-sewer',
				area: 'placement',
				severity: 'blocker',
				detail: `Ghost.Quest.spawn is only called by SewerLevel on depths 2-4; ${depth} was not rolled and no RNG was consumed.`,
			})], this.snapshot())
		}
		const preplacedCell = options.preplacedCell
		if (preplacedCell !== undefined && (!Number.isSafeInteger(preplacedCell) || preplacedCell < 0)) {
			throw new GhostQuestError('missing-dependency', 'preplacedCell must be a non-negative integer')
		}
		const gaps: GhostQuestGap[] = []
		let ghostCell: Cell
		let attempts: number
		if (preplacedCell !== undefined) {
			// Already validated by the generation hook (solid/openSpace/exit).
			ghostCell = preplacedCell
			attempts = 1
		} else {
			const chance = this.dependency.rng.Int(5 - depth)
			if (chance !== 0) {
				return this.spawnOutcome(false, 'chance-failed', null, 0, null, [], this.snapshot())
			}
			ghostCell = -1
			attempts = 0
			const maxAttempts = this.dependency.maxSpawnPlacementAttempts ?? 1000
			for (;;) {
				attempts++
				if (attempts > maxAttempts) {
					throw new GhostQuestError(
						'spawn-placement-exhausted',
						`Sad Ghost room placement exhausted ${maxAttempts} attempts`,
					)
				}
				ghostCell = this.dependency.randomRoomCell()
				if (ghostCell !== -1 && this.dependency.isGhostCellValid(ghostCell)) break
			}
		}

		const type = ghostQuestTypeForDepth(depth)
		const armorTier = this.dependency.rng.chances(GHOST_QUEST_TIER_WEIGHTS)
		const armorInfo = GHOST_QUEST_ARMOR_BY_TIER[armorTier]
		if (armorInfo === undefined) {
			throw new GhostQuestError('invalid-tier-roll', `Armor tier chances returned ${armorTier}`)
		}
		const weaponTier = this.dependency.rng.chances(GHOST_QUEST_TIER_WEIGHTS)
		const category = ghostQuestWeaponCategory(weaponTier)

		let armor: ItemState | null = null
		try {
			armor = this.dependency.createItem(
				armorInfo.typeId,
				this.dependency.nextItemId(),
				resolveLocation(this.dependency),
				1,
			)
		} catch (error) {
			gaps.push(Object.freeze({
				code: 'reward-armor-creation-failed',
				area: 'reward',
				severity: 'blocker',
				detail: `${armorInfo.upstreamClass} could not be created by the injected content factory: ${String(error)}`,
			}))
			throw new GhostQuestError(
				'reward-armor-creation-failed',
				`Could not create quest armor ${armorInfo.upstreamClass}: ${String(error)}`,
			)
		}

		let weapon: ItemState | null = null
		try {
			const generator = this.dependency.generatorFactory({ rng: this.dependency.rng, depth })
			if (generator === undefined || typeof generator.random !== 'function') {
				throw new GhostQuestError('missing-dependency', 'generatorFactory must return an object with random(category)')
			}
			const result = generator.random(category)
			if (result.item === null) {
				gaps.push(Object.freeze({
					code: 'reward-weapon-generation-gap',
					area: 'reward',
					severity: 'blocker',
					detail: `Generator ${category} produced no weapon item (${result.requestedClass}); no substitute weapon is used.`,
				}))
			}
			if (!result.streamExact) {
				gaps.push(Object.freeze({
					code: 'reward-weapon-stream-inexact',
					area: 'reward',
					severity: 'blocker',
					detail: `Generator ${category} reported streamExact=false; the item random() draws were not replayed.`,
				}))
			}
			for (const gap of result.gaps) gaps.push(mapGeneratorGap(gap))
			weapon = result.item === null ? null : cloneItem(result.item)
		} catch (error) {
			if (error instanceof GhostQuestError) throw error
			throw new GhostQuestError(
				'reward-generation-failed',
				`Generator ${category} failed: ${String(error)}`,
			)
		}

		const itemLevel = ghostQuestItemLevel(this.dependency.rng.Float())
		const finalArmor = stripArmorState(armor, itemLevel)
		const finalWeapon = weapon === null ? null : stripWeaponState(weapon, itemLevel)

		const enchant = rollPoolAffix(this.dependency.rng, ENCHANTMENT_AFFIX_POOL)
		const glyph = rollPoolAffix(this.dependency.rng, GLYPH_AFFIX_POOL)
		const keepChance = ghostQuestEnchantKeepThreshold(readParchmentScrapLevel(this.dependency))
		const keep = this.dependency.rng.Float() <= keepChance

		this.state.spawned = true
		this.state.type = type
		this.state.given = false
		this.state.processed = false
		this.state.depth = depth
		this.state.weapon = finalWeapon
		this.state.armor = finalArmor
		this.state.enchant = keep ? enchant : null
		this.state.glyph = keep ? glyph : null

		return this.spawnOutcome(true, 'placed', ghostActorSpawn(ghostCell), attempts, category, gaps, this.snapshot())
	}

	private spawnOutcome(
		spawned: boolean,
		reason: GhostQuestSpawnOutcome['reason'],
		ghost: GhostActorSpawn | null,
		placementAttempts: number,
		generatorCategory: GeneratorCategory | null,
		gaps: readonly GhostQuestGap[],
		state: GhostQuestSnapshot,
	): GhostQuestSpawnOutcome {
		return Object.freeze({
			spawned,
			reason,
			ghost,
			placementAttempts,
			generatorCategory,
			state,
			gaps: Object.freeze([...gaps]),
		})
	}

	interact(context: GhostQuestInteractContext): GhostQuestInteractOutcome {
		if (!this.state.spawned) {
			return this.interactOutcome('not-spawned', null, null, null, [], 'not-applicable', [Object.freeze({
				code: 'ghost-not-spawned', area: 'engine', severity: 'blocker',
				detail: 'Ghost.interact is unreachable when Quest.spawned is false; no Ghost actor exists.',
			})])
		}
		if (!context.isHero) {
			return this.interactOutcome('npc-swap', null, null, null, [], 'not-applicable', [])
		}
		if (!this.state.given) {
			const bossCell = this.dependency.randomRespawnCell()
			if (bossCell === -1) {
				return this.interactOutcome('boss-placement-failed', null, null, null, [], 'not-applicable', [Object.freeze({
					code: 'boss-placement-failed', area: 'placement', severity: 'blocker',
					detail: 'Level.randomRespawnCell(ghost) returned -1; upstream does not set Quest.given and shows no window, so the player can interact again.',
				})])
			}
			this.state.given = true
			const type = this.requireType()
			const boss = this.bossSpawn(type, bossCell)
			const dialogue = ghostQuestIntroDialogue(type, context.heroName ?? '英雄')
			return this.interactOutcome('quest-dialogue', dialogue, null, boss, [], 'not-applicable', [])
		}
		if (this.state.weapon !== null) {
			const type = this.requireType()
			if (this.state.processed) {
				const rewardDialogue = ghostQuestRewardDialogue(type)
				const rewardOptions: GhostQuestRewardOption[] = []
				if (this.state.weapon !== null) rewardOptions.push(Object.freeze({ slot: 'weapon' as const, item: cloneItem(this.state.weapon) }))
				if (this.state.armor !== null) rewardOptions.push(Object.freeze({ slot: 'armor' as const, item: cloneItem(this.state.armor) }))
				return this.interactOutcome('reward-window', null, rewardDialogue, null, rewardOptions, 'allowed', [])
			}
			return this.interactOutcome('quest-reminder', ghostQuestReminderDialogue(type), null, null, [], 'not-applicable', [])
		}
		// Quest.given && Quest.weapon == null: upstream shows nothing.
		return this.interactOutcome('silent', null, null, null, [], 'not-applicable', [Object.freeze({
			code: 'missing-quest-weapon', area: 'reward', severity: 'partial',
			detail: 'Quest.given is true but Quest.weapon is null (missing reward factory/content gap); upstream also shows no window in this state.',
		})])
	}

	private interactOutcome(
		kind: GhostQuestInteractKind,
		dialogue: GhostQuestDialogue | null,
		rewardDialogue: GhostQuestRewardDialogue | null,
		boss: GhostQuestBossSpawn | null,
		rewardOptions: readonly GhostQuestRewardOption[],
		cancel: 'allowed' | 'not-applicable',
		gaps: readonly GhostQuestGap[],
	): GhostQuestInteractOutcome {
		return Object.freeze({
			kind,
			dialogue,
			rewardDialogue,
			boss,
			rewardOptions: Object.freeze([...rewardOptions]),
			cancel,
			state: this.snapshot(),
			gaps: Object.freeze([...gaps]),
		})
	}

	private requireType(): GhostQuestType {
		if (this.state.type === 0) {
			throw new GhostQuestError('invalid-save', 'Spawned Sad Ghost quest has no type')
		}
		return this.state.type
	}

	private bossSpawn(type: GhostQuestType, cell: Cell): GhostQuestBossSpawn {
		const spec = GHOST_QUEST_MOB_SPECS[type]
		return Object.freeze({
			type,
			upstreamClass: spec.upstreamClass,
			suggestedContentId: spec.suggestedContentId,
			cell,
			spec,
			source: 'actors/mobs/npcs/Ghost.java' as const,
		})
	}

	/** `Ghost.Quest.process()`, called by the quest enemy's die(). */
	process(currentDepth: number): GhostQuestProcessOutcome {
		const active = this.state.spawned
			&& this.state.given
			&& !this.state.processed
			&& this.state.depth === currentDepth
		if (!active) {
			return Object.freeze({
				processed: false,
				scoreDelta: 0,
				message: null,
				sound: null,
				restoreLevelMusic: false,
				state: this.snapshot(),
				gaps: Object.freeze([]),
			})
		}
		this.state.processed = true
		return Object.freeze({
			processed: true,
			scoreDelta: 1000,
			message: GHOST_QUEST_FIND_ME_MESSAGE,
			sound: 'ghost' as const,
			restoreLevelMusic: true,
			state: this.snapshot(),
			gaps: Object.freeze([]),
		})
	}

	/** `Ghost.Quest.active()` at the supplied `Dungeon.depth`. */
	activeAt(currentDepth: number): boolean {
		return this.state.spawned
			&& this.state.given
			&& !this.state.processed
			&& this.state.depth === currentDepth
	}

	/** `Ghost.Quest.processed()`. */
	processed(): boolean {
		return this.state.spawned && this.state.processed
	}

	/** `Ghost.Quest.completed()`: processed and both reward slots cleared. */
	completed(): boolean {
		return this.processed() && this.state.weapon === null && this.state.armor === null
	}

	/** `Ghost.Quest.complete()` clears only the two reward slots. */
	complete(): GhostQuestSnapshot {
		this.state.weapon = null
		this.state.armor = null
		return this.snapshot()
	}

	/** `WndSadGhost.RewardWindow` Cancel: close the window, leave the quest untouched. */
	cancelReward(): GhostQuestCancelOutcome {
		const canCancel = this.state.spawned && this.state.processed && this.state.weapon !== null
		return Object.freeze({
			cancelled: canCancel,
			reason: canCancel ? 'cancelled' as const : 'no-reward-window' as const,
			state: this.snapshot(),
			gaps: Object.freeze([]),
		})
	}

	/** `WndSadGhost.selectReward`: apply the separate affix, identify, pick up/drop, complete. */
	selectReward(context: GhostQuestRewardSelectionContext): GhostQuestRewardSelectionOutcome {
		const gaps: GhostQuestGap[] = []
		if (!this.state.spawned || !this.state.processed || this.state.weapon === null) {
			return Object.freeze({
				selected: false,
				reason: 'no-reward-window' as const,
				item: null,
				farewell: null,
				ghostDies: false,
				removeLandmark: false,
				scoreDelta: 0,
				state: this.snapshot(),
				gaps: Object.freeze([]),
			})
		}
		const chosen = context.slot === 'weapon' ? this.state.weapon : this.state.armor
		if (chosen === null) {
			return Object.freeze({
				selected: false,
				reason: 'slot-empty' as const,
				item: null,
				farewell: null,
				ghostDies: false,
				removeLandmark: false,
				scoreDelta: 0,
				state: this.snapshot(),
				gaps: Object.freeze([]),
			})
		}

		const affix = context.slot === 'weapon' ? this.state.enchant : this.state.glyph
		let item = cloneItem(chosen)
		item = applyRewardAffix(item, context.slot, affix)
		item = withRewardState(item)
		const pickedUp = context.canPickUp?.(item) ?? true
		item = Object.freeze({
			...item,
			location: pickedUp
				? Object.freeze({ kind: 'inventory' as const, ownerId: context.heroId, containerId: null })
				: Object.freeze({ kind: 'heap' as const, levelId: context.levelId, cell: context.ghostCell }),
		})

		if (affix !== null && !affix.runtimeSupported) {
			gaps.push(Object.freeze({
				code: 'unsupported-reward-affix-runtime',
				area: 'reward',
				severity: 'partial',
				detail: `Rolled ${affix.upstreamClass}; the local runtime has no executable ${affix.kind}, so the schema field stays null while the exact affix id is stored as metadata.`,
			}))
		}

		// Quest.complete(): both reward slots disappear regardless of which was chosen.
		this.state.weapon = null
		this.state.armor = null
		return Object.freeze({
			selected: true,
			reason: 'selected' as const,
			item,
			farewell: GHOST_QUEST_FAREWELL,
			ghostDies: true,
			removeLandmark: true,
			scoreDelta: 0,
			state: this.snapshot(),
			gaps: Object.freeze(gaps),
		})
	}

	/** `Ghost.Quest.reset()`: spawned and the four reward fields, nothing else. */
	reset(): GhostQuestSnapshot {
		this.state.spawned = false
		this.state.weapon = null
		this.state.armor = null
		this.state.enchant = null
		this.state.glyph = null
		return this.snapshot()
	}

	/**
	 * Versioned web equivalent of Ghost.Quest.storeInBundle. Like upstream, only
	 * type/given/processed/depth/weapon/armor are written when spawned, and
	 * enchant/glyph are written only when enchant != null.
	 */
	save(): GhostQuestSave {
		const base = {
			schema: GHOST_QUEST_SCHEMA,
			version: GHOST_QUEST_VERSION,
			spawned: this.state.spawned,
		}
		if (!this.state.spawned) return Object.freeze(base)
		return Object.freeze({
			...base,
			type: this.requireType(),
			given: this.state.given,
			processed: this.state.processed,
			depth: this.state.depth,
			weapon: this.state.weapon === null ? null : cloneItem(this.state.weapon),
			armor: this.state.armor === null ? null : cloneItem(this.state.armor),
			...(this.state.enchant === null ? {} : {
				enchant: cloneAffix(this.state.enchant),
				glyph: cloneAffix(this.state.glyph),
			}),
		})
	}

	/** Restore a save payload. Unknown schema/version/affix classes are rejected. */
	restore(save: unknown): GhostQuestSnapshot {
		const parsed = typeof save === 'string' ? JSON.parse(save) as unknown : save
		if (!isRecord(parsed)) throw new GhostQuestError('invalid-save', 'Sad Ghost quest save must be an object')
		if (parsed.schema !== GHOST_QUEST_SCHEMA) {
			throw new GhostQuestError('invalid-save', `Unexpected Sad Ghost quest schema ${String(parsed.schema)}`)
		}
		if (parsed.version !== GHOST_QUEST_VERSION) {
			throw new GhostQuestError('incompatible-version', `Unsupported Sad Ghost quest save version ${String(parsed.version)}`)
		}
		if (typeof parsed.spawned !== 'boolean') throw new GhostQuestError('invalid-save', 'spawned must be a boolean')
		if (!parsed.spawned) {
			this.state = initialState()
			return this.snapshot()
		}
		const type = parsed.type
		if (type !== 1 && type !== 2 && type !== 3) throw new GhostQuestError('invalid-save', 'Invalid quest type')
		if (typeof parsed.given !== 'boolean' || typeof parsed.processed !== 'boolean') {
			throw new GhostQuestError('invalid-save', 'given/processed must be booleans')
		}
		if (!Number.isSafeInteger(parsed.depth) || (parsed.depth as number) < 2 || (parsed.depth as number) > 4) {
			throw new GhostQuestError('invalid-save', 'Invalid quest depth')
		}
		if (parsed.processed && !parsed.given) throw new GhostQuestError('invalid-save', 'processed requires given')
		const weapon = parseItem(parsed.weapon, 'weapon')
		const armor = parseItem(parsed.armor, 'armor')
		const enchant = parseAffix(parsed.enchant, 'enchantment')
		if (parsed.enchant === null || parsed.enchant === undefined) {
			if (parsed.glyph !== null && parsed.glyph !== undefined) {
				throw new GhostQuestError('invalid-save', 'glyph cannot exist without a paired enchantment')
			}
		}
		const glyph = parseAffix(parsed.glyph, 'glyph')
		this.state = {
			spawned: true,
			type,
			given: parsed.given,
			processed: parsed.processed,
			depth: parsed.depth as number,
			weapon,
			armor,
			enchant,
			glyph,
		}
		return this.snapshot()
	}

	/** Alias matching upstream naming. */
	store(): GhostQuestSave {
		return this.save()
	}

	/** Alias matching upstream naming. */
	restoreFromSave(save: unknown): GhostQuestSnapshot {
		return this.restore(save)
	}
}


/* -------------------------------------------------------------------------- */
/* Reference tables for tests/integration                                    */
/* -------------------------------------------------------------------------- */

export interface GhostQuestLootReference {
	readonly type: GhostQuestType
	readonly loot: GhostQuestMobLoot
}

export const GHOST_QUEST_LOOT_REFERENCE: readonly GhostQuestLootReference[] = Object.freeze(
	([1, 2, 3] as const).map(type => Object.freeze({
		type,
		loot: GHOST_QUEST_MOB_SPECS[type].loot,
	})),
)

/** Explicit depth assertion used by call sites; avoids silently accepting Depth 26. */
export function assertGhostQuestSpawnDepth(depth: number): Depth {
	if (!isGhostQuestSpawnDepth(depth)) {
		throw new RangeError(`Sad Ghost quest spawn requires depth 2, 3 or 4, received ${depth}`)
	}
	return depth as Depth
}
