/*
 * WndInfoSubclass data from the pinned upstream HeroSubClass enum and
 * actors_zh.properties:
 *   actors.hero.herosubclass.<id>            (title)
 *   actors.hero.herosubclass.<id>_desc       (full description)
 *   HeroSubClass.icon() -> HeroIcon frames 0..11
 *
 * Battlemage's staff-specific paragraph is conditional on the imbued wand in
 * upstream. This projection displays the base description and the currently
 * imbued staff name separately; it never invents an extra effect paragraph.
 */
import type { SubclassId } from '../../game/contracts'
import { SUBCLASS_TALENT_TIERS, TALENT_DEFINITIONS, type TalentId } from '../../game/talent-data'
import { SUBCLASS_ICON_INDEX } from './window-icons'

export interface SubclassDefinition {
  readonly id: SubclassId
  readonly title: string
  readonly description: string
  readonly icon: number
  /** Upstream WndInfoSubclass embeds Talent.initSubclassTalents(tier 3). */
  readonly talents: readonly TalentId[]
}

export const SUBCLASS_DEFINITIONS: Readonly<Record<SubclassId, SubclassDefinition>> = Object.freeze({
  berserker: Object.freeze({
    id: 'berserker', title: '狂战士', icon: SUBCLASS_ICON_INDEX.berserker, talents: SUBCLASS_TALENT_TIERS.berserker,
    description: `狂战士会在他受到物理伤害时获得怒气，甚至包括被其护甲所格挡的伤害！怒气会随时间稳定流逝，但会在狂战士生命值较低时流逝更慢。

怒气可使狂战士造成最多50%额外伤害。怒气为满时，狂战士可以进行狂暴，获得爆发性护盾，而只要狂战士仍有护盾剩余，其怒气也会保持不变。护盾会随狂战士护甲等级的增长而增长，并且在其生命值较低时护盾可被大幅强化。在他进行狂暴之后，狂战士需要时间稍作休息。`,
  }),
  gladiator: Object.freeze({
    id: 'gladiator', title: '角斗士', icon: SUBCLASS_ICON_INDEX.gladiator, talents: SUBCLASS_TALENT_TIERS.gladiator,
    description: `每当角斗士以近战武器或投掷武器成功击中目标时，他都会积累一点连击。如果角斗士在5回合之内(击杀后15回合之内)未能成功命中目标，那么其连击会被重置。

随着角斗士积累连击，他可以使用一系列必中的连击战技：
2连击：击退敌人，保留连击
4连击：造成基于护甲的伤害
6连击：招架攻击，保留连击
8连击：攻击目标与附近敌人
10连击：每连击一次就攻击一次`,
  }),
  battlemage: Object.freeze({
    id: 'battlemage', title: '战斗法师', icon: SUBCLASS_ICON_INDEX.battlemage, talents: SUBCLASS_TALENT_TIERS.battlemage,
    description: `战斗法师使用魔杖近战时会附带类似附魔的额外效果，效果取决于魔杖所灌注的法杖种类，每种法杖各不相同。用魔杖近战打击还会为其恢复0.5点充能。`,
  }),
  warlock: Object.freeze({
    id: 'warlock', title: '术士', icon: SUBCLASS_ICON_INDEX.warlock, talents: SUBCLASS_TALENT_TIERS.warlock,
    description: `术士在对角色使用法杖时有概率为其施加灵魂标记。施加灵魂标记的概率与标记的持续时间随法杖等级增加而上升。

术士攻击被标记的敌人时，每造成5点伤害，就恢复2点生命值。此效果只对物理攻击有效，对法杖施法的伤害无效！`,
  }),
  assassin: Object.freeze({
    id: 'assassin', title: '刺客', icon: SUBCLASS_ICON_INDEX.assassin, talents: SUBCLASS_TALENT_TIERS.assassin,
    description: `刺客会在隐形时准备强力的一击。他准备的时间越长，下次攻击就越致命。准备阶段最多累计9回合。

准备充分后，刺客的下一次攻击会造成额外伤害，能闪现向目标，甚至还能直接斩杀足够虚弱的敌人。`,
  }),
  freerunner: Object.freeze({
    id: 'freerunner', title: '疾行者', icon: SUBCLASS_ICON_INDEX.freerunner, talents: SUBCLASS_TALENT_TIERS.freerunner,
    description: `疾行者在奔跑时会累积动量。他每次移动获得1点动量，最多累积10点，在不移动时动量会迅速衰减。动量可用于开启逸动状态，每点动量获取2回合逸动。

逸动状态下的疾行者以双倍速度跑动，并获得正比于自身等级的额外闪避。逸动状态结束后，疾行者需休息一会以重新积累动量。`,
  }),
  sniper: Object.freeze({
    id: 'sniper', title: '狙击手', icon: SUBCLASS_ICON_INDEX.sniper, talents: SUBCLASS_TALENT_TIERS.sniper,
    description: `狙击手是远程战斗大师，她的远程攻击无视敌人护甲。使用投掷武器击中敌人后，女猎手能对目标施以狙击标记，以使用灵能弓对此敌人发射一次追击。追击的形式取决于弓的强化方式。

未强化的弓会射出一支伤害稍低的速射箭矢，但射击不耗时。强化速度的弓会连射三箭，每支箭的伤害较低但能触发附魔，射击耗时1回合。强化伤害的弓会射出一支必中的狙杀箭矢，造成基于距离的额外伤害，射击耗时2回合。`,
  }),
  warden: Object.freeze({
    id: 'warden', title: '守望者', icon: SUBCLASS_ICON_INDEX.warden, talents: SUBCLASS_TALENT_TIERS.warden,
    description: `守望者与自然之力有强大的联结，这赋予了她多项有关植物的能力。守望者具有穿透高草与枯草的视野。

守望者种下的种子周围会生出草，在踩踏植物时会获得额外效果取代原本效果，使得所有植株对其完全无害。`,
  }),
  champion: Object.freeze({
    id: 'champion', title: '勇士', icon: SUBCLASS_ICON_INDEX.champion, talents: SUBCLASS_TALENT_TIERS.champion,
    description: `勇士善使近战武器，除了主武器，她还能再装备一件副武器。勇士用主武器进行普通攻击，但她可以不耗时地切换主、副武器，也能施放两武器各自的武技。

她还额外有2点武技充能上限，且武技充能回复速率提升50%。`,
  }),
  monk: Object.freeze({
    id: 'monk', title: '武僧', icon: SUBCLASS_ICON_INDEX.monk, talents: SUBCLASS_TALENT_TIERS.monk,
    description: `武僧的武术造诣十分深厚。她在击败敌人时能够积蓄内力，并用于施放诸多防御性和功能性的能力。内力不会随时间流失，但具有基于武僧等级的存储上限。

1点内力：疾速出拳，连续打击目标
2点内力：聚精会神，闪避下次受击
3点内力：瞬间位移，冲向附近位置
4点内力：蓄力飞踢，击退附近敌人
5点内力：清除状态，充能法杖神器`,
  }),
  priest: Object.freeze({
    id: 'priest', title: '祭司', icon: SUBCLASS_ICON_INDEX.priest, talents: SUBCLASS_TALENT_TIERS.priest,
    description: `祭司获得一系列全新升级的法术，其主要强调远程攻击与魔法物品兼容。

祭司每经50回合可以免费施放一次神导之光，可通过其任何直接作用于敌人的法术施加光耀，并可通过盟友、法杖和某些神器消耗光耀以造成等同于祭司等级+5的额外伤害。

祭司还会获得法术破晓辐光，消耗2点充能以驱散黑暗，为视野内所有敌人触发并施加光耀，并将其短暂击晕。`,
  }),
  paladin: Object.freeze({
    id: 'paladin', title: '圣骑士', icon: SUBCLASS_ICON_INDEX.paladin, talents: SUBCLASS_TALENT_TIERS.paladin,
    description: `圣骑士获得一系列全新升级的法术，其主要强调近战攻击与武器护甲兼容。

圣骑士的法术神圣武器与神圣护甲获得大幅强化，其不再覆盖已有的附魔与刻印，并可通过施放其他法术延长其时效。

圣骑士还会获得法术至圣斩击，进行一次带有额外伤害与附魔强度的必中近战攻击。`,
  }),
})

export function subclassDefinition(subclass: SubclassId | null | undefined): SubclassDefinition | null {
  if (!subclass) return null
  return Object.hasOwn(SUBCLASS_DEFINITIONS, subclass) ? SUBCLASS_DEFINITIONS[subclass] : null
}

export function subclassTalentDefinition(id: TalentId) {
  return TALENT_DEFINITIONS[id]
}
