/*
 * Shattered Dungeon Web — generated class/subclass talent registry.
 *
 * Derived from the pinned upstream Talent.java enum, class/subclass
 * initializers and actors_zh.properties. Includes armor-ability T4 talents.
 */
import type { HeroClass, SubclassId } from './contracts'

export type TalentId =
  | 'adventurers-intuition'
  | 'aggressive-barrier'
  | 'ally-warp'
  | 'arcane-vision'
  | 'assassins-reach'
  | 'aura-of-protection'
  | 'backup-barrier'
  | 'barkskin'
  | 'beaming-ray'
  | 'blast-radius'
  | 'bless'
  | 'body-form'
  | 'body-replacement'
  | 'body-slam'
  | 'bounty-hunter'
  | 'cached-rations'
  | 'cleanse'
  | 'cleave'
  | 'cloned-armor'
  | 'close-the-gap'
  | 'combined-energy'
  | 'combined-lethality'
  | 'conserved-magic'
  | 'counter-ability'
  | 'deadly-followup'
  | 'deathless-fury'
  | 'deathly-durability'
  | 'desperate-power'
  | 'directed-power'
  | 'divine-intervention'
  | 'divine-sense'
  | 'double-jump'
  | 'double-mark'
  | 'durable-projectiles'
  | 'durable-tips'
  | 'eagle-eye'
  | 'elemental-power'
  | 'elemental-reach'
  | 'elimination-match'
  | 'empowered-strike'
  | 'empowering-meal'
  | 'endless-rage'
  | 'energizing-meal'
  | 'enhanced-combo'
  | 'enhanced-lethality'
  | 'enhanced-rings'
  | 'enlightening-meal'
  | 'enraged-catalyst'
  | 'evasive-armor'
  | 'even-the-odds'
  | 'excess-charge'
  | 'expanding-wave'
  | 'expose-weakness'
  | 'fan-of-blades'
  | 'farsight'
  | 'fear-the-reaper'
  | 'feigned-retreat'
  | 'fire-everything'
  | 'flash'
  | 'focused-meal'
  | 'followup-strike'
  | 'go-for-the-eyes'
  | 'growing-power'
  | 'hallowed-ground'
  | 'hasty-retreat'
  | 'hearty-meal'
  | 'heightened-senses'
  | 'heroic-energy'
  | 'hold-fast'
  | 'holy-intuition'
  | 'holy-lance'
  | 'impact-wave'
  | 'improvised-projectiles'
  | 'inscribed-power'
  | 'inscribed-stealth'
  | 'invigorating-meal'
  | 'invigorating-victory'
  | 'iron-stomach'
  | 'iron-will'
  | 'judgement'
  | 'lay-on-hands'
  | 'lethal-defense'
  | 'lethal-haste'
  | 'lethal-momentum'
  | 'life-link'
  | 'light-cloak'
  | 'light-reading'
  | 'lingering-magic'
  | 'liquid-agility'
  | 'liquid-nature'
  | 'liquid-willpower'
  | 'longrange-warp'
  | 'mind-form'
  | 'mnemonic-prayer'
  | 'monastic-vigor'
  | 'mystical-charge'
  | 'mystical-meal'
  | 'natures-aid'
  | 'natures-bounty'
  | 'natures-wrath'
  | 'necromancers-minions'
  | 'patient-strike'
  | 'perfect-copy'
  | 'point-blank'
  | 'precise-assault'
  | 'projectile-momentum'
  | 'projecting-blades'
  | 'protective-shadows'
  | 'provoked-anger'
  | 'ratforcements'
  | 'ratlomacy'
  | 'ratsistance'
  | 'reactive-barrier'
  | 'recall-inscription'
  | 'rejuvenating-steps'
  | 'remote-beacon'
  | 'rogues-foresight'
  | 'runic-transference'
  | 'satiated-spells'
  | 'scholars-intuition'
  | 'searing-light'
  | 'seer-shot'
  | 'shadow-blade'
  | 'shadow-step'
  | 'shared-enchantment'
  | 'shared-upgrades'
  | 'shield-battery'
  | 'shield-of-light'
  | 'shielding-dew'
  | 'shock-force'
  | 'shrug-it-off'
  | 'silent-steps'
  | 'soul-eater'
  | 'soul-siphon'
  | 'speedy-stealth'
  | 'spirit-blades'
  | 'spirit-form'
  | 'stasis'
  | 'strengthening-meal'
  | 'striking-force'
  | 'striking-wave'
  | 'strongman'
  | 'sucker-punch'
  | 'sunray'
  | 'survivalists-intuition'
  | 'sustained-retribution'
  | 'swift-equip'
  | 'swift-spirit'
  | 'telefrag'
  | 'thiefs-intuition'
  | 'twin-upgrades'
  | 'unencumbered-spirit'
  | 'varied-charge'
  | 'veterans-intuition'
  | 'wall-of-light'
  | 'wand-preservation'
  | 'weapon-recharging'
  | 'wide-search'
  | 'wild-momentum'
  | 'wild-power'

export interface TalentDefinition {
  readonly id: TalentId
  readonly icon: number
  readonly maxPoints: number
  readonly title: string
  readonly description: string
}

export const TALENT_DEFINITIONS: Readonly<Record<TalentId, TalentDefinition>> = Object.freeze({
  'adventurers-intuition': { id: 'adventurers-intuition', icon: 129, maxPoints: 2, title: "探险直觉", description: "_+1：_决斗家鉴定武器的速度提升至原来的_2.5倍_，鉴定护甲的速度提升至原来的_1.75倍_。\n_+2：_决斗家能在_装备武器时_将其直接鉴定，且鉴定护甲的速度提升至原来的_2.5倍_。" },
  'aggressive-barrier': { id: 'aggressive-barrier', icon: 131, maxPoints: 2, title: "烈气护盾", description: "_+1：_决斗家在生命值不高于50%最大生命值时，使用武技会获得_3点护盾_。\n\n_+2：_决斗家在生命值不高于50%最大生命值时，使用武技会获得_5点护盾_。" },
  'ally-warp': { id: 'ally-warp', icon: 42, maxPoints: 3, title: "移形换位", description: "_+1：_法师可以选取一名_2格范围内_的友方单位，与其瞬间交换位置。\n\n_+2：_法师可以选取一名_4格范围内_的友方单位，与其瞬间交换位置。\n\n_+3：_法师可以选取一名_6格范围内_的友方单位，与其瞬间交换位置。\n\n法师不能与无法移动的友方单位交换位置。" },
  'arcane-vision': { id: 'arcane-vision', icon: 39, maxPoints: 2, title: "奥术感知", description: "_+1：_当法师对敌人施法时，获得对它们的灵视感知，持续_10回合_。\n\n_+2：_当法师对敌人施法时，获得对它们的灵视感知，持续_15回合_。" },
  'assassins-reach': { id: 'assassins-reach', icon: 76, maxPoints: 3, title: "超距索命", description: "_+1：_刺客每级阶段准备的闪现距离由1/2/3/4格延长至_1/3/4/6格_。\n\n_+2：_刺客每级阶段准备的闪现距离由1/2/3/4格延长至_2/4/6/8格_。\n\n_+3：_刺客每级阶段准备的闪现距离由1/2/3/4格延长至_2/5/7/10格_。\n\n这种闪现可以越过危险地形或敌人，但不能穿透墙壁等坚固地形。" },
  'aura-of-protection': { id: 'aura-of-protection', icon: 175, maxPoints: 3, title: "守御灵光", description: "_+1：_圣骑士可以施放法术_守御灵光_，消耗2点充能以使圣骑士与2格范围内的所有盟友获得_20%伤害减免_与圣骑士护甲_50%刻印强化_。\n\n_+2：_圣骑士可以施放法术_守御灵光_，消耗2点充能以使圣骑士与2格范围内的所有盟友获得_30%伤害减免_与圣骑士护甲_75%刻印强化_。\n\n_+3：_圣骑士可以施放法术_守御灵光_，消耗2点充能以使圣骑士与2格范围内的所有盟友获得_40%伤害减免_与圣骑士护甲_100%刻印强化_。" },
  'backup-barrier': { id: 'backup-barrier', icon: 35, maxPoints: 2, title: "备用屏障", description: "_+1：_每当法师释放魔杖最后一点充能，他获得_3点护盾_。\n\n_+2：_每当法师释放魔杖最后一点充能，他获得_5点护盾_。" },
  'barkskin': { id: 'barkskin', icon: 111, maxPoints: 3, title: "树肤韧甲", description: "_+1：_踏上未枯萎的高草或植物时，守望者获得_她等级0~33%_点，每回合衰减的树肤护甲。\n\n_+2：_踏上未枯萎的高草或植物时，守望者获得_她等级0~67%_点，每回合衰减的树肤护甲。\n\n_+3：_踏上未枯萎的高草或植物时，守望者获得_她等级0~100%_点，每回合衰减的树肤护甲。" },
  'beaming-ray': { id: 'beaming-ray', icon: 183, maxPoints: 4, title: "光灵召唤", description: "牧师可以施放法术_光灵召唤_，消耗1点充能以使强化盟友释放传送光束。光束可穿透墙壁并传送盟友至指定位置。若该位置有敌人，盟友会出现在敌人附近并将其作为攻击目标。该法术还可传送通常情况下无法移动的盟友，但若如此做则传送光束范围减半。\n\n_+1：_传送光束的最大范围为_4格_，并使万物一心对最近敌人的伤害加成提升至_35%_，持续10回合。\n\n_+2：_传送光束的最大范围为_8格_，并使万物一心对最近敌人的伤害加成提升至_40%_，持续10回合。\n\n_+3：_传送光束的最大范围为_12格_，并使万物一心对最近敌人的伤害加成提升至_45%_，持续10回合。\n\n_+4：_传送光束的最大范围为_16格_，并使万物一心对最近敌人的伤害加成提升至_50%_，持续10回合。" },
  'blast-radius': { id: 'blast-radius', icon: 49, maxPoints: 4, title: "广域打击", description: "_+1：_元素风暴的半径由4格扩大至_5格_。\n\n_+2：_元素风暴的半径由4格扩大至_6格_。\n\n_+3：_元素风暴的半径由4格扩大至_7格_。\n\n_+4：_元素风暴的半径由4格扩大至_8格_。" },
  'bless': { id: 'bless', icon: 168, maxPoints: 2, title: "神圣祝福", description: "_+1：_牧师可以施放法术_神圣祝福_，消耗1点充能以使自身获得_6回合赐福与10点护盾_或使其他单位获得_10回合赐福与10点治疗_。\n\n_+2：_牧师可以施放法术_神圣祝福_，消耗1点充能以使自身获得_10回合赐福与15点护盾_或使其他单位获得_15回合赐福与15点治疗_。\n\n该法术的溢出治疗将被转化为护盾。" },
  'body-form': { id: 'body-form', icon: 180, maxPoints: 4, title: "体之位格", description: "牧师可以施放法术_体之位格_，消耗2点充能以使三位一体模拟牧师本局已鉴定的附魔或刻印。\n\n_+1：_使用三位一体时，牧师会获得所选附魔或刻印的效果_20回合_。\n\n_+2：_使用三位一体时，牧师会获得所选附魔或刻印的效果_27回合_。\n\n_+3：_使用三位一体时，牧师会获得所选附魔或刻印的效果_33回合_。\n\n_+4：_使用三位一体时，牧师会获得所选附魔或刻印效果_40回合_。\n\n三位一体同时只能模拟一种体之位格效果。选择罕见而强力的刻印时，三位一体的护甲充能消耗更高。" },
  'body-replacement': { id: 'body-replacement', icon: 82, maxPoints: 4, title: "替身掩护", description: "_+1：_闪现时，盗贼会留下一个有_20点生命与1~3点护甲_的替身木桩。\n\n_+2：_闪现时，盗贼会留下一个有_40点生命与2~6点护甲_的替身木桩。\n\n_+3：_闪现时，盗贼会留下一个有_60点生命与3~9点护甲_的替身木桩。\n\n_+4：_闪现时，盗贼会留下一个有_80点生命与4~12点护甲_的替身木桩。\n\n同一时间只可存在一个替身木桩。" },
  'body-slam': { id: 'body-slam', icon: 17, maxPoints: 4, title: "肉弹冲击", description: "_+1：_战士英勇之跃落地时，对所有相邻敌人造成_1~4+25%护甲_的伤害。\n\n_+2：_战士英勇之跃落地时，对所有相邻敌人造成_2~8+50%护甲_的伤害。\n\n_+3：_战士英勇之跃落地时，对所有相邻敌人造成_3~12+75%护甲_的伤害。\n\n_+4：_战士英勇之跃落地时，对所有相邻敌人造成_4~16+100%护甲_的伤害。" },
  'bounty-hunter': { id: 'bounty-hunter', icon: 77, maxPoints: 3, title: "赏金猎手", description: "_+1：_被刺客用技能斩杀的敌人，依据准备阶段的等级，其战利品掉落概率提升_2/4/8/16%_。\n\n_+2：_被刺客用技能斩杀的敌人，依据准备阶段的等级，其战利品掉落概率提升_4/8/16/32%_。\n\n_+3：_被刺客用技能斩杀的敌人，依据准备阶段的等级，其战利品掉落概率提升_6/12/24/48%_。" },
  'cached-rations': { id: 'cached-rations', icon: 64, maxPoints: 2, title: "备用口粮", description: "_+1：_盗贼在探索后续几层地牢时，可以于箱子中找出_2包备用口粮_。\n\n_+2：_盗贼在探索后续几层地牢时，可以于箱子中找出_3包备用口粮_。\n\n备用口粮可快速食用，能回复中等饱食度、恢复5点生命值，并为暗影斗篷回复1点充能。" },
  'cleanse': { id: 'cleanse', icon: 169, maxPoints: 3, title: "神圣净化", description: "_+1：_牧师可以施放法术_神圣净化_，消耗2点充能以使自身和附近任何盟友_清除负面状态效果_并获得_10点护盾_。\n\n_+2：_牧师可以施放法术_神圣净化_，消耗2点充能以使自身和附近任何盟友获得_3回合全面净化_与_20点护盾_。\n\n_+3：_牧师可以施放法术_神圣净化_，消消耗2点充能以使自身和附近任何盟友获得_5回合全面净化_与_30点护盾_。" },
  'cleave': { id: 'cleave', icon: 14, maxPoints: 3, title: "连战热忱", description: "_+1：_当角斗士击杀一名敌人时，_30回合_内再次攻击仍继承连击数。\n\n_+2：_当角斗士击杀一名敌人时，_45回合_内再次攻击仍继承连击数。\n\n_+3：_当角斗士击杀一名敌人时，_60回合_内再次攻击仍继承连击数。" },
  'cloned-armor': { id: 'cloned-armor', icon: 88, maxPoints: 4, title: "影塑之甲", description: "_+1：_暗影映像获得其主人护甲值的_12%_，有_25%_概率使用主人护甲的刻印。\n\n_+2：_暗影映像获得其主人护甲值的_24%_，有_50%_概率使用主人护甲的刻印。\n\n_+3：_暗影映像获得其主人护甲值的_36%_，有_75%_概率使用主人护甲的刻印。\n\n_+4：_暗影映像获得其主人护甲值的_48%_，有_100%_概率使用主人护甲的刻印。" },
  'close-the-gap': { id: 'close-the-gap', icon: 145, maxPoints: 4, title: "跨越彼端", description: "_+1：_发起决斗时，决斗家会向她的目标闪现_至多2格_距离。\n\n_+2：_发起决斗时，决斗家会向她的目标闪现_至多3格_距离。\n\n_+3：_发起决斗时，决斗家会向她的目标闪现_至多4格_距离。\n\n_+4：_发起决斗时，决斗家会向她的目标闪现_至多5格_距离。\n\n这种闪现可以越过危险地形或敌人，但不能穿透墙壁等坚固地形。闪现距离也会纳入决斗发起距离的判定。" },
  'combined-energy': { id: 'combined-energy', icon: 144, maxPoints: 3, title: "阴阳调和", description: "_+1：_如果武僧在5回合内使用了一次武技与一门_4+内力消耗_的武功，她就会回复1点内力。\n\n_+2：_如果武僧在5回合内使用了一次武技与一门_3+内力消耗_的武功，她就会回复1点内力。\n\n_+3：_如果武僧在5回合内使用了一次武技与一门_2+内力消耗_的武功，她就会回复1点内力。" },
  'combined-lethality': { id: 'combined-lethality', icon: 141, maxPoints: 3, title: "复合损伤", description: "_+1：_如果勇士在使用一把武器的武技后立刻使用不同的近战武器进行攻击，则此次攻击将处决_生命值低于13%_的非Boss敌人。\n\n_+2：_如果勇士在使用一把武器的武技后立刻用不同的近战武器进行攻击，则此次攻击将处决_生命值低于27%_的非Boss敌人\n\n_+3：_如果勇士在使用一把武器的武技后立刻用不同的近战武器进行攻击，则此次攻击将处决_生命值低于40%_的非Boss敌人。\n\n此次攻击可以是一次普通的近战武器攻击，也可以是武技中的一部分。" },
  'conserved-magic': { id: 'conserved-magic', icon: 54, maxPoints: 4, title: "节能施法", description: "_+1：_狂野魔法每次释放法杖消耗的充能由0.5点下降至_0.33点_，并且狂野魔法有_25%概率_不花费时间。\n\n_+2：_狂野魔法每次释放法杖消耗的充能由0.5点下降至_0.225点_，并且狂野魔法有_50%概率_不花费时间。\n\n_+3：_狂野魔法每次释放法杖消耗的充能由0.5点下降至_0.15点_，并且狂野魔法有_75%概率_不花费时间。\n\n_+4：_狂野魔法每次释放法杖消耗的充能由0.5点下降至_0.1点_，并且狂野魔法有_100%概率_不花费时间。" },
  'counter-ability': { id: 'counter-ability', icon: 153, maxPoints: 4, title: "武技反击", description: "_+1：_如果决斗家在残影受到攻击后的3回合内使用了一次武技，那么她将立即回复_0.38点武技充能_。\n\n_+2：_如果决斗家在残影受到攻击后的3回合内使用了一次武技，那么她将立刻回复_0.77点武技充能_。\n\n_+3：_如果决斗家在残影受到攻击后的3回合内使用了一次武技，那么她将立刻回复_1.13点武技充能_。\n\n_+4：_如果决斗家在残影受到攻击后的3回合内使用了一次武技，那么她将立刻回复_1.5点武技充能_。" },
  'deadly-followup': { id: 'deadly-followup', icon: 138, maxPoints: 3, title: "夺命追击", description: "_+1：_当决斗家使用投掷武器命中敌人，她在随后5回合对其造成的近战伤害增加_10%_。\n\n_+2：_当决斗家使用投掷武器命中敌人，她在随后5回合对其造成的近战伤害增加_20%_。\n\n_+3：_当决斗家使用投掷武器命中敌人，她在随后5回合对其造成的近战伤害增加_30%_。" },
  'deathless-fury': { id: 'deathless-fury', icon: 12, maxPoints: 3, title: "不朽骤雨", description: "_+1：_当狂战士即将死亡，且怒气值至少达到100%时，将自动狂暴化。触发后该效果需要_3个英雄等级_来冷却。\n\n_+2：_当狂战士即将死亡，且怒气值至少达到100%时，将自动狂暴化。触发后该效果需要_2个英雄等级_来冷却。\n\n_+3：_当狂战士即将死亡，且怒气值至少达到100%时，将自动狂暴化。触发后该效果需要_1个英雄等级_来冷却。\n\n注意，当狂暴结束时，若狂战士的生命为0，则仍会死亡。" },
  'deathly-durability': { id: 'deathly-durability', icon: 85, maxPoints: 4, title: "死神外衣", description: "_+1：_死于夺命印记的敌人会赋予盗贼其被印记时生命值_13%_的护盾。\n\n_+2：_死于夺命印记的敌人会赋予盗贼其被印记时生命值_25%_的护盾。\n\n_+3：_死于夺命印记的敌人会赋予盗贼其被印记时生命值_38%_的护盾。\n\n_+4：_死于夺命印记的敌人会赋予盗贼其被印记时生命值_50%_的护盾。" },
  'desperate-power': { id: 'desperate-power', icon: 41, maxPoints: 3, title: "绝境迫能", description: "_+1：_法师的法杖和魔杖使用最后一点充能的施法效果获得_1级额外等级_。\n\n_+2：_法师的法杖和魔杖使用最后一点充能的施法效果获得_2级额外等级_。\n\n_+3：_法师的法杖和魔杖使用最后一点充能的施法效果获得_3级额外等级_。" },
  'directed-power': { id: 'directed-power', icon: 150, maxPoints: 4, title: "能量导引", description: "_+1：_元素打击效果范围内每有一个敌人，对主要目标的直接攻击就会获得_+30%附魔强度_。\n\n_+2：_元素打击效果范围内每有一个敌人，对主要目标的直接攻击就会获得_+60%附魔强度_。\n\n_+3：_元素打击效果范围内每有一个敌人，对主要目标的直接攻击就会获得_+90%附魔强度_。\n\n_+4：_元素打击效果范围内每有一个敌人，对主要目标的直接攻击就会获得_+120%附魔强度_。" },
  'divine-intervention': { id: 'divine-intervention', icon: 177, maxPoints: 4, title: "神圣干预", description: "_+1：_开启超凡升天时，牧师可以施放法术_神圣干预_，以强化牧师与所有盟友的护盾至_150点_并延长超凡升天_3回合_。\n\n_+2：_开启超凡升天时，牧师可以施放法术_神圣干预_，以强化牧师与所有盟友的护盾至_200点_并延长超凡升天_4回合_。\n\n_+3：_开启超凡升天时，牧师可以施放法术_神圣干预_，以强化牧师与所有盟友的护盾至_250点_并延长超凡升天_5回合_。\n\n_+4：_开启超凡升天时，牧师可以施放法术_神圣干预_，以强化牧师与所有盟友的护盾至_300点_并延长超凡升天_6回合_。\n\n神圣干预消耗高达5点圣典充能，并且在同次超凡升天中只能施放一次神圣干预。" },
  'divine-sense': { id: 'divine-sense', icon: 167, maxPoints: 2, title: "神圣感知", description: "_+1：_牧师可以施放法术_神圣感知_，消耗2点充能以不耗时获得持续50回合，_8格范围_的灵视感知。\n\n_+2：_牧师可以施放法术_神圣感知_，消耗2点充能以不耗时获得持续50回合，_12格范围_的灵视感知。" },
  'double-jump': { id: 'double-jump', icon: 19, maxPoints: 4, title: "二段跳跃", description: "_+1：_战士使用英勇跳跃后，3回合内下一次使用充能消耗减少_16%_。\n\n_+2：_战士使用英勇跳跃后，3回合内下一次使用充能消耗减少_30%_。\n\n_+3：_战士使用英勇跳跃后，3回合内下一次使用充能消耗减少_40%_。\n\n_+4：_战士使用英勇跳跃后，3回合内下一次使用充能消耗减少_50%_。" },
  'double-mark': { id: 'double-mark', icon: 86, maxPoints: 4, title: "双重印记", description: "_+1：_标记一个目标后立即标记另一目标时，标记的充能消耗降低_30%_。\n\n_+2：_标记一个目标后立即标记另一目标时，标记的充能消耗降低_50%_。\n\n_+3：_标记一个目标后立即标记另一目标时，标记的充能消耗降低_65%_。\n\n_+4：_标记一个目标后立即标记另一目标时，标记的充能消耗降低_75%_。" },
  'durable-projectiles': { id: 'durable-projectiles', icon: 104, maxPoints: 2, title: "矢石保养", description: "_+1：_女猎手手中的投掷武器获得_50%额外耐久_。\n\n_+2：_女猎手手中的投掷武器获得_75%额外耐久_。" },
  'durable-tips': { id: 'durable-tips', icon: 110, maxPoints: 3, title: "持久药液", description: "_+1：_守望者的涂药飞镖拥有_2倍耐久_。\n\n_+2：_守望者的涂药飞镖拥有_3倍耐久_。\n\n_+3：_守望者的涂药飞镖拥有_4倍耐久_。" },
  'eagle-eye': { id: 'eagle-eye', icon: 119, maxPoints: 4, title: "鹰之瞭望", description: "_+1：_飞鹰的视野范围由6格提升至_7格_。\n\n_+2：_飞鹰的视野范围由6格提升至_8格_。\n\n_+3：_飞鹰的视野范围由6格提升至_9格_，并获得_2格_的灵视感知。\n\n_+4：_飞鹰的视野范围由6格提升至_10格_，并获得_3格_的灵视感知。" },
  'elemental-power': { id: 'elemental-power', icon: 50, maxPoints: 4, title: "元素之力", description: "_+1：_元素风暴的威力提升_25%_。\n\n_+2：_元素风暴的威力提升_50%_。\n\n_+3：_元素风暴的威力提升_75%_。\n\n_+4：_元素风暴的威力提升_100%_。" },
  'elemental-reach': { id: 'elemental-reach', icon: 148, maxPoints: 4, title: "元素延展", description: "_+1：_元素打击的效果范围由4格扩大至_5格_，扩散角度由65度展宽至_75度_。\n\n_+2：_元素打击的效果范围由4格扩大至_6格_，扩散角度由65度展宽至_85度_。\n\n_+3：_元素打击的效果范围由4格扩大至_7格_，扩散角度由65度展宽至_95度_。\n\n_+4：_元素打击的效果范围由4格扩大至_8格_，扩散角度由65度展宽至_105度_。" },
  'elimination-match': { id: 'elimination-match', icon: 147, maxPoints: 4, title: "连续淘汰", description: "_+1：_如果决斗家在决斗结束之后的3回合内再次发起决斗，那么该次决斗消耗的充能_减少16%_。\n\n_+2：_如果决斗家在决斗结束之后的3回合内再次发起决斗，那么该次决斗消耗的充能_减少30%_。\n\n_+3：_如果决斗家在决斗结束之后的3回合内再次发起决斗，那么该次决斗消耗的充能_减少40%_。\n\n_+4：_如果决斗家在决斗结束之后的3回合内再次发起决斗，那么该次决斗消耗的充能_减少50%_。" },
  'empowered-strike': { id: 'empowered-strike', icon: 43, maxPoints: 3, title: "蓄能打击", description: "_+1：_战斗法师使用魔杖施法后，魔杖的首次近战攻击将造成_16%额外伤害_，且额外效果具有_50%强度提升_。\n\n_+2：_战斗法师使用魔杖施法后，魔杖的首次近战攻击将造成_33%额外伤害_，且额外效果具有_100%强度提升_。\n\n_+3：_战斗法师使用魔杖施法后，魔杖的首次近战攻击将造成_50%额外伤害_，且额外效果具有_150%强度提升_。" },
  'empowering-meal': { id: 'empowering-meal', icon: 32, maxPoints: 2, title: "盈能一餐", description: "_+1：_进食会为法师接下来3次法杖造成的伤害增加_2点额外伤害_。\n\n_+2：_进食会为法师接下来3次法杖造成的伤害增加_3点额外伤害_。" },
  'endless-rage': { id: 'endless-rage', icon: 11, maxPoints: 3, title: "洪荒之怒", description: "_+1：_狂战士的怒气上限提升至_116%_。\n\n_+2：_狂战士的怒气上限提升至_133%_。\n\n_+3：_狂战士的怒气上限提升至_150%_。\n\n怒气值超过100%时，每1%额外怒气将会提升1%护盾，并降低1%的狂暴冷却，但伤害提升效果不会超过50%。" },
  'energizing-meal': { id: 'energizing-meal', icon: 36, maxPoints: 2, title: "充能一餐", description: "_+1：_法师进食只花费1回合，并获得_5回合的法杖充能_。\n\n_+2：_法师进食只花费1回合，并获得_8回合的法杖充能_。" },
  'enhanced-combo': { id: 'enhanced-combo', icon: 16, maxPoints: 3, title: "战技强化", description: "_+1：_当角斗士的连击数达到7或以上时，冲击的击退距离提升至3且附带眩晕，并可将敌人击落深渊。\n\n_+2：_除+1的增益外，当角斗士的连击数达到9或以上时，招架反击对一回合内的多次攻击有效。\n\n_+3：_除+1和+2的增益外，角斗士在使用撞击，横扫和暴雨时可跃过 连击数/3 格的地格来接近敌人。" },
  'enhanced-lethality': { id: 'enhanced-lethality', icon: 75, maxPoints: 3, title: "直击要害", description: "_+1：_刺客每级阶段准备可以直接斩杀敌人的生命值阈值由3/10/20/50%提升至_4/13/27/67%_。\n\n_+2：_刺客每级阶段准备可以直接斩杀敌人的生命值阈值由3/10/20/50%提升至_5/17/33/83%_。\n\n_+3：_刺客每级阶段准备可以直接斩杀敌人的生命值阈值由3/10/20/50%提升至_6/20/40/100%_。" },
  'enhanced-rings': { id: 'enhanced-rings', icon: 73, maxPoints: 3, title: "戒指强化", description: "_+1：_使用神器后的_3回合_内，盗贼的所有戒指都会提升1级。\n\n_+2：_使用神器后的_6回合_内，盗贼的所有戒指都会提升1级。\n\n_+3：_使用神器后的_9回合_内，盗贼的所有戒指都会提升1级。" },
  'enlightening-meal': { id: 'enlightening-meal', icon: 164, maxPoints: 2, title: "启蒙圣餐", description: "_+1：_牧师进食只花费1回合，并获得_0.67点圣典充能_。\n\n_+2：_牧师进食只花费1回合，并获得_1点圣典充能_。" },
  'enraged-catalyst': { id: 'enraged-catalyst', icon: 13, maxPoints: 3, title: "怒气导魔", description: "_+1：_狂战士拥有越多怒气，他武器上的附魔或诅咒触发的概率越高，在100%怒气达到最大效果，触发概率_提升至1.15倍_。\n\n_+2：_狂战士拥有越多怒气，他武器上的附魔或诅咒触发的概率越高，在100%怒气达到最大效果，触发概率_提升至1.30倍_。\n\n_+3：_狂战士拥有越多怒气，他武器上的附魔或诅咒触发的概率越高，在100%怒气达到最大效果，触发概率_提升至1.45倍_。" },
  'evasive-armor': { id: 'evasive-armor', icon: 78, maxPoints: 3, title: "灵猴之护", description: "_+1：_处于逸动状态时，每点超出护甲需求的力量使疾行者额外获得_1点闪避_。\n\n_+2：_处于逸动状态时，每点超出护甲需求的力量使疾行者额外获得_2点闪避_。\n\n_+3：_处于逸动状态时，每点超出护甲需求的力量使疾行者额外获得_3点闪避_。" },
  'even-the-odds': { id: 'even-the-odds', icon: 25, maxPoints: 4, title: "情势反转", description: "_+1：_战士在苦痛坚忍结束时，周围两格每有一名敌人，增加_5%额外伤害_。\n\n_+2：_战士在苦痛坚忍结束时，周围两格每有一名敌人，增加_10%额外伤害_。\n\n_+3：_战士在苦痛坚忍结束时，周围两格每有一名敌人，增加_15%额外伤害_。\n\n_+4：_战士在苦痛坚忍结束时，周围两格每有一名敌人，增加_20%额外伤害_。" },
  'excess-charge': { id: 'excess-charge', icon: 45, maxPoints: 3, title: "盈能屏障", description: "_+1：_战斗法师的魔杖满充能时，其上的每级升级都会在他下一次使用魔杖施法时使自身获得_0.67点护盾_。\n\n_+2：_战斗法师的魔杖满充能时，其上的每级升级都会在他下一次使用魔杖施法时使自身获得_1.33点护盾_。\n\n_+3：_战斗法师的魔杖满充能时，其上的每级升级都会在他下一次使用魔杖施法时使自身获得_2点护盾_。" },
  'expanding-wave': { id: 'expanding-wave', icon: 20, maxPoints: 4, title: "广域冲击", description: "_+1：_震地冲击的射程由5格扩大至_6格_，角度由60度展宽至_75度_。\n\n_+2：_震地冲击的射程由5格扩大至_7格_，角度由60度展宽至_90度_。\n\n_+3：_震地冲击的射程由5格扩大至_8格_，角度由60度展宽至_105度_。\n\n_+4：_震地冲击的射程由5格扩大至_9格_，角度由60度展宽至_120度_。" },
  'expose-weakness': { id: 'expose-weakness', icon: 152, maxPoints: 4, title: "弱点看破", description: "_+1：_攻击了决斗家残影的敌人会获得_2回合_虚弱和易伤。\n\n_+2：_攻击了决斗家残影的敌人会获得_4回合_虚弱和易伤。\n\n_+3：_攻击了决斗家残影的敌人会获得_6回合_虚弱和易伤。\n\n_+4：_攻击了决斗家残影的敌人会获得_8回合_虚弱和易伤。" },
  'fan-of-blades': { id: 'fan-of-blades', icon: 113, maxPoints: 4, title: "千叶刀扇", description: "_+1：_灵魂飞刃最多能命中_1个额外目标_，造成50%的伤害。目标须在视野内且与原目标同处于_30度_扇形内。\n\n_+2：_灵魂飞刃最多能命中_2个额外目标_，造成50%的伤害。目标须在视野内且与原目标同处于_60度_扇形内。\n\n_+3：_灵魂飞刃最多能命中_3个额外目标_，造成50%的伤害。目标须在视野内且与原目标同处于_90度_扇形内。\n\n_+4：_灵魂飞刃最多能命中_4个额外目标_，造成50%的伤害。目标须在视野内且与原目标同处于_120度_扇形内。" },
  'farsight': { id: 'farsight', icon: 107, maxPoints: 3, title: "鹰眼远视", description: "_+1：_狙击手的视野范围_扩大25%_。\n\n_+2：_狙击手的视野范围_扩大50%_。\n\n_+3：_狙击手的视野范围_扩大75%_。" },
  'fear-the-reaper': { id: 'fear-the-reaper', icon: 84, maxPoints: 4, title: "恐惧蔓延", description: "_+1：_具有夺命印记的敌人在生命值降为0时会获得_残废_效果。\n\n_+2：_具有夺命印记的敌人在生命值降为0时会获得_残废与恐惧_效果。\n\n_+3：_具有夺命印记的敌人在生命值降为0时会获得_残废与恐惧_效果，并且3格距离内的其他敌人也会获得_残废_效果。\n\n_+4：_具有夺命印记的敌人在生命值降为0时会获得_残废与恐惧_效果，并且3格距离内的其他敌人也会获得_残废与恐惧_效果。" },
  'feigned-retreat': { id: 'feigned-retreat', icon: 151, maxPoints: 4, title: "佯装撤退", description: "_+1：_如果一个敌人攻击了决斗家的残影，那么决斗家会获得_2回合_极速。\n\n_+2：_如果一个敌人攻击了决斗家的残影，那么决斗家会获得_4回合_极速。\n\n_+3：_如果一个敌人攻击了决斗家的残影，那么决斗家会获得_6回合_极速。\n\n_+4：_如果一个敌人攻击了决斗家的残影，那么决斗家会获得_8回合_极速。" },
  'fire-everything': { id: 'fire-everything', icon: 53, maxPoints: 4, title: "法力倾泻", description: "_+1：_狂野魔法将释放法杖由4次提升至_5次_，并且每一根法杖有_25%的概率_可被释放3次。\n\n_+2：_狂野魔法将释放法杖由4次提升至_6次_，并且每一根法杖有_50%的概率_可被释放3次。\n\n_+3：_狂野魔法将释放法杖由4次提升至_7次_，并且每一根法杖有_75%的概率_可被释放3次。\n\n_+4：_狂野魔法将释放法杖由4次提升至_8次_，并且每一根法杖有_100%的概率_可被释放3次。" },
  'flash': { id: 'flash', icon: 179, maxPoints: 4, title: "天堂阶梯", description: "_+1：_开启超凡升天时，牧师可以施放法术_天堂阶梯_，以传送至最多_3格_外。\n\n_+2：_开启超凡升天时，牧师可以施放法术_天堂阶梯_，以传送至最多_4格_外。\n\n_+3：_开启超凡升天时，牧师可以施放法术_天堂阶梯_，以传送至最多_5格_外。\n\n_+4：_开启超凡升天时，牧师可以施放法术_天堂阶梯_，以传送至最多_6格_外。\n\n天堂阶梯初始消耗2点圣典充能，并且在同次开启超凡升天时每次施放都会+1充能消耗。" },
  'focused-meal': { id: 'focused-meal', icon: 132, maxPoints: 2, title: "专注一餐", description: "_+1：_决斗家进食只花费1回合，并获得_0.67点武技充能_。\n\n_+2：_决斗家进食只花费1回合，并获得_1点武技充能_。" },
  'followup-strike': { id: 'followup-strike', icon: 98, maxPoints: 2, title: "追加打击", description: "_+1：_当女猎手用她的弓或其它投掷武器击中敌人时，她对该敌人的下一次近战攻击将造成_2点额外伤害_。\n\n_+2：_当女猎手用她的弓或其他投掷武器击中敌人时。她对该敌人的下一次近战攻击将造成_3点额外伤害_。" },
  'go-for-the-eyes': { id: 'go-for-the-eyes', icon: 120, maxPoints: 4, title: "夺目利爪", description: "_+1：_飞鹰在攻击时会扑抓敌人的眼睛并令其致盲_2回合_。\n\n_+2：_飞鹰在攻击时会扑抓敌人的眼睛并令其致盲_5回合_。\n\n_+3：_飞鹰在攻击时会扑抓敌人的眼睛并令其致盲_5回合_，并附加_2回合_的残废。\n\n_+4：_飞鹰在攻击时会扑抓敌人的眼睛并令其致盲_5回合_，并附加_5回合_的残废。" },
  'growing-power': { id: 'growing-power', icon: 116, maxPoints: 4, title: "茁壮之力", description: "_+1：_自然之力对射击速度与移动速度的加成由33%与100%提升至_38%_与_125%_。\n\n_+2：_自然之力对射击速度与移动速度的加成由33%与100%提升至_42%_与_150%_。\n\n_+3：_自然之力对射击速度与移动速度的加成由33%与100%提升至_46%_与_175%_。\n\n_+4：_自然之力对射击速度与移动速度的加成由33%与100%提升至_50%_与_200%_。" },
  'hallowed-ground': { id: 'hallowed-ground', icon: 172, maxPoints: 3, title: "神圣领域", description: "_+1：_祭司可以施放法术_神圣领域_，消耗2点充能以创造_3x3范围_，持续20回合的神圣领域。\n\n_+2：_祭司可以施放法术_神圣领域_，消耗2点充能以创造_5x5范围_，持续20回合的神圣领域。\n\n_+3：_祭司可以施放法术_神圣领域_，消耗2点充能以创造_7x7范围_，持续20回合的神圣领域。\n\n施放时，法术会立即治疗盟友15点生命值，短暂缠绕敌人并扩散矮草。之后，神圣领域会缓慢治疗盟友、残疾敌人并随机催生高草。神圣领域会为祭司提供护盾而非治疗，并且神圣领域会被火焰摧毁。" },
  'hasty-retreat': { id: 'hasty-retreat', icon: 81, maxPoints: 4, title: "猜我在哪", description: "_+1：_盗贼在闪现后获得_1回合_的极速与隐形。\n\n_+2：_盗贼在闪现后获得_2回合_的极速与隐形。\n\n_+3：_盗贼在闪现后获得_3回合_的极速与隐形。\n\n_+4：_盗贼在闪现后获得_4回合_的极速与隐形。" },
  'hearty-meal': { id: 'hearty-meal', icon: 0, maxPoints: 2, title: "丰盛一餐", description: "_+1：_ 战士在生命值不高于33%时进食将恢复_4点生命_。\n\n_+2：_ 战士在生命值不高于33%时进食将恢复_6点生命_。" },
  'heightened-senses': { id: 'heightened-senses', icon: 103, maxPoints: 2, title: "敏锐感知", description: "_+1：_女猎手能获得对_她周围2格范围内_所有单位的灵视感知。\n\n_+2：_女猎手能获得对_她周围3格范围内_所有单位的灵视感知。" },
  'heroic-energy': { id: 'heroic-energy', icon: 26, maxPoints: 4, title: "英勇能量", description: "_+1：_发动英雄护甲能力的充能消耗_减少12%_。\n\n_+2：_发动英雄护甲能力的充能消耗_减少23%_。\n\n_+3：_发动英雄护甲能力的充能消耗_减少32%_。\n\n_+4：_发动英雄护甲能力的充能消耗_减少40%_。" },
  'hold-fast': { id: 'hold-fast', icon: 9, maxPoints: 3, title: "不动如山", description: "_+1：_当战士装备着其纹章等待时，他可获得_1~2点护甲_并将连击和护盾的衰减速度减缓_50%_，直至他移动为止。\n\n_+2：_当战士装备着其纹章等待时，他可获得_2~4点护甲_并将连击和护盾的衰减速度减缓_75%_，直至他移动为止。\n\n_+3：_当战士装备着其纹章等待时，他可获得_3~6点护甲_并将连击和护盾的衰减速度减缓_100%_，直至他移动为止。" },
  'holy-intuition': { id: 'holy-intuition', icon: 161, maxPoints: 2, title: "神圣预知", description: "_+1：_牧师可以施放法术_神圣预知_，消耗_3点充能_以揭示物品有无诅咒。\n\n_+2：_牧师可以施放法术_神圣预知_，消耗_2点充能_以揭示物品有无诅咒。" },
  'holy-lance': { id: 'holy-lance', icon: 171, maxPoints: 3, title: "神圣标枪", description: "_+1：_祭司可以施放法术_神圣标枪_，消耗4点充能以造成致命的_30~55点伤害_。\n\n_+2：_祭司可以施放法术_神圣标枪_，消耗4点充能以造成致命的_45~83点伤害_。\n\n_+3：_祭司可以施放法术_神圣标枪_，消耗4点充能以造成致命的_60~110点伤害_。\n\n圣枪必定对恶魔和亡灵敌人造成最大伤害。圣枪有30回合的冷却，之后才能再次施放。" },
  'impact-wave': { id: 'impact-wave', icon: 18, maxPoints: 4, title: "堕天一击", description: "_+1：_战士英勇之跃落地时，击退所有相邻敌人_2格_，有_25%概率_使其获得5回合易伤。\n\n_+2：_战士英勇之跃落地时，击退所有相邻敌人_3格_，有_50%概率_使其获得5回合易伤。\n\n_+3：_战士英勇之跃落地时，击退所有相邻敌人_4格_，有_75%概率_使其获得5回合易伤。\n\n_+4：_战士英勇之跃落地时，击退所有相邻敌人_5格_，有_100%概率_使其获得5回合易伤。" },
  'improvised-projectiles': { id: 'improvised-projectiles', icon: 8, maxPoints: 2, title: "即兴投掷", description: "_+1：_战士向敌人扔出非投掷武器的物品时会对其造成_2回合_的致盲效果。这个天赋有50回合的冷却时间。\n\n_+2：_战士向敌人扔出非投掷武器的物品时会对其造成_3回合_的致盲效果。这个天赋有50回合的冷却时间。" },
  'inscribed-power': { id: 'inscribed-power', icon: 37, maxPoints: 2, title: "卷藏秘能", description: "_+1：_当法师阅读卷轴或使用法术结晶后，他接下来的_2次法杖施法_提升2级。\n\n_+2：_当法师阅读卷轴或使用法术结晶后，他接下来的_3次法杖施法_提升2级。\n\n如果使用的是升级卷轴、嬗变卷轴或须用前述卷轴炼制的炼金物品，则法杖的强化施法次数翻倍。\n\n对产量较高的炼金物品(如大多数结晶)，这项天赋会基于该物品的单次产出数量概率触发。" },
  'inscribed-stealth': { id: 'inscribed-stealth', icon: 69, maxPoints: 2, title: "卷藏匿影", description: "_+1：_盗贼阅读卷轴或使用法术结晶后会获得_3回合_的隐形。\n\n_+2：_盗贼阅读卷轴或使用法术结晶后会获得_5回合_的隐形。\n\n如果使用的是升级卷轴、嬗变卷轴或须用前述卷轴炼制的炼金物品，则获得的隐形效果时长翻倍。\n\n对产量较高的炼金物品(如大多数结晶)，这项天赋会基于该物品的单次产出数量概率触发。" },
  'invigorating-meal': { id: 'invigorating-meal', icon: 100, maxPoints: 2, title: "活力一餐", description: "_+1：_女猎手进食只花费1回合(食用浆果不花费回合)，并获得_1回合的极速_。\n\n_+2：_女猎手进食只花费1回合(食用浆果不花费回合)，并获得_2回合的极速_。" },
  'invigorating-victory': { id: 'invigorating-victory', icon: 146, maxPoints: 4, title: "凯旋复苏", description: "_+1：_如果决斗家在决斗结束前击败了目标，则恢复_5+30%决斗中承伤_的生命值。\n\n_+2：_如果决斗家在决斗结束前击败了目标，则恢复_10+50%决斗中承伤_的生命值。\n\n_+3：_如果决斗家在决斗结束前击败了目标，则恢复_15+65%决斗中承伤_的生命值。\n\n_+4：_如果决斗家在决斗结束前击败了目标，则恢复_20+75%决斗中承伤_的生命值。" },
  'iron-stomach': { id: 'iron-stomach', icon: 4, maxPoints: 2, title: "钢铁之胃", description: "_+1：_战士进食只花费1回合，并在进食过程中获得_75%的伤害抗性_。\n\n_+2：_战士进食只花费1回合，并在进食过程中获得_100%的伤害抗性_。" },
  'iron-will': { id: 'iron-will', icon: 3, maxPoints: 2, title: "钢铁意志", description: "_+1：_战士的纹章所提供的护盾_增加1点_。\n\n_+2：_战士的纹章所提供的护盾_增加2点_。" },
  'judgement': { id: 'judgement', icon: 178, maxPoints: 4, title: "终末天启", description: "_+1：_开启超凡升天时，牧师可以施放法术_终末天启_，以对视野内所有敌人造成_10~20点伤害_。\n\n_+2：_开启超凡升天时，牧师可以施放法术_终末天启_，以对视野内所有敌人造成_15~30点伤害_。\n\n_+3：_开启超凡升天时，牧师可以施放法术_终末天启_，以对视野内所有敌人造成_20~40点伤害_。\n\n_+4：_开启超凡升天时，牧师可以施放法术_终末天启_，以对视野内所有敌人造成_25~50点伤害_。\n\n终末天启消耗3点圣典充能。牧师自进入超凡升天以来或自上次施放终末天启以来的每次施法都会额外造成33%伤害。" },
  'lay-on-hands': { id: 'lay-on-hands', icon: 174, maxPoints: 3, title: "圣疗之触", description: "_+1：_圣骑士可以施放法术_圣疗之触_，消耗1点充能以立即治疗附近一个单位_15点生命值_，或使圣骑士获得_15点护盾_。\n\n_+2：_圣骑士可以施放法术_圣疗之触_，消耗1点充能以立即治疗附近一个单位_20点生命值_，或使圣骑士获得_20点护盾_。\n\n_+3：_圣骑士可以施放法术_圣疗之触_，消耗1点充能以立即治疗附近一个单位_25点生命值_，或使圣骑士获得_25点护盾_。\n\n该法术的溢出治疗将被转化为护盾。圣疗可被重复施放，但无法立即施加超过三次施法数值的护盾。" },
  'lethal-defense': { id: 'lethal-defense', icon: 15, maxPoints: 3, title: "以战养战", description: "_+1：_当角斗士使用连击战技击杀一名敌人时，破损纹章护盾的剩余冷却时间会减少_50回合_。\n\n_+2：_当角斗士使用连击战技击杀一名敌人时，破损纹章护盾的剩余冷却时间会减少_100回合_。\n\n_+3：_当角斗士使用连击战技击杀一名敌人时，破损纹章护盾的剩余冷却时间会减少_150回合_。\n\n该天赋可将护盾剩余冷却时间减至最低-150回合，意味着护盾可在生效后立刻冷却完毕，以便再次激活护盾。" },
  'lethal-haste': { id: 'lethal-haste', icon: 135, maxPoints: 2, title: "夺命余势", description: "_+1：_决斗家用武技击杀一名敌人后，获得_3回合_瞬间移动效果。\n\n_+2：_决斗家用武技击杀一名敌人后，获得_5回合_瞬间移动效果。" },
  'lethal-momentum': { id: 'lethal-momentum', icon: 7, maxPoints: 2, title: "手起刀落", description: "_+1：_战士使用物理武器击杀敌人的一击有_67%的概率_不消耗回合数。\n\n_+2：_战士使用物理武器击杀敌人的一击有_100%的概率_不消耗回合数。" },
  'life-link': { id: 'life-link', icon: 184, maxPoints: 4, title: "血色羁绊", description: "牧师可以施放法术_血色羁绊_，消耗2点充能以使牧师自身与强化盟友之间建立生命联结。该法术会使牧师与其盟友共享所受伤害，并使3阶及以下的增益型牧师法术对任何一方施放时对双方均生效。\n\n_+1：_生命联结持续_10回合_并使万物一心的伤害减免提升至_35%_。\n\n_+2：_生命联结持续_13回合_并使万物一心的伤害减免提升至_40%_。\n\n_+3：_生命联结持续_17回合_并使万物一心的伤害减免提升至_45%_。\n\n_+4：_生命联结持续_20回合_并使万物一心的伤害减免提升至_50%_。" },
  'light-cloak': { id: 'light-cloak', icon: 74, maxPoints: 3, title: "轻便斗篷", description: "_+1：_盗贼不装备暗影斗篷也能使用其功能，但未装备时斗篷的充能速率会降至_25%_。\n\n_+2：_盗贼不装备暗影斗篷也能使用其功能，但未装备时斗篷的充能速率会降至_50%_。\n\n_+3：_盗贼不装备暗影斗篷也能使用其功能，但未装备时斗篷的充能速率会降至_75%_。" },
  'light-reading': { id: 'light-reading', icon: 170, maxPoints: 3, title: "轻量阅读", description: "_+1：_牧师不装备圣典也能使用其功能，但未装备时圣典的充能速率会降至_25%_。\n\n_+2：_牧师不装备圣典也能使用其功能，但未装备时圣典的充能速率会降至_50%_。\n\n_+3：_牧师不装备圣典也能使用其功能，但未装备时圣典的充能速率会降至_75%_。" },
  'lingering-magic': { id: 'lingering-magic', icon: 34, maxPoints: 2, title: "波涌余威", description: "_+1：_当法师用魔杖或法杖施法后，他的下一次物理攻击将造成_1~2点额外伤害_。\n\n_+2：_当法师用魔杖或法杖施法后，他的下一次物理攻击将造成_2点额外伤害_。" },
  'liquid-agility': { id: 'liquid-agility', icon: 133, maxPoints: 2, title: "液蕴机敏", description: "_+1：_决斗家在饮用或投掷一瓶药剂、魔药或秘药的期间拥有_4倍闪避_，并且她在5回合内的下一次近战攻击拥有_3倍精准_。\n\n_+2：_决斗家在饮用或投掷一瓶药剂、魔药或秘药的期间拥有_无限闪避_，并且她在5回合内的下一次近战攻击拥有_无限精准_。\n\n如果使用的是力量药剂、经验药剂或须用前述药剂炼制的炼金物品，则闪避加成会额外持续一回合，精准加成会额外持续一次攻击。\n\n对产量较高的炼金物品(如水爆魔药)，这项天赋会基于该物品的单次产出数量概率触发。" },
  'liquid-nature': { id: 'liquid-nature', icon: 101, maxPoints: 2, title: "液蕴自然", description: "_+1：_当女猎手饮用或投掷一瓶药剂、魔药或秘药时，周围会生出_最多4格高草丛_，且周围的敌人会被缠绕_1回合_。\n\n_+2：_当女猎手饮用或投掷一瓶药剂、魔药或秘药时，周围会生出_最多6格高草丛_，且周围的敌人会被缠绕_2回合_。\n\n如果使用的是力量药剂、经验药剂或须用前述药剂炼制的炼金物品，则高草丛的生长量和缠绕的时长均翻倍。\n\n对产量较高的炼金物品(如水爆魔药)，这项天赋会基于制成该物品的多少而有概率触发。" },
  'liquid-willpower': { id: 'liquid-willpower', icon: 5, maxPoints: 2, title: "液蕴意志", description: "_+1：_当战士饮用或投掷一瓶药剂、魔药或秘药时，他会获得他_最大生命值6.5%的护盾_。\n\n_+2：_当战士饮用或投掷一瓶药剂、魔药或秘药时，他会获得他_最大生命值10%的护盾_。\n\n如果使用的是力量药剂、经验药剂或须用前述药剂炼制的炼金物品，则获得的护盾量翻倍。\n\n对产量较高的炼金物品(如水爆魔药)，这项天赋会基于该物品的单次产出数量概率触发。" },
  'longrange-warp': { id: 'longrange-warp', icon: 57, maxPoints: 4, title: "长途传送", description: "_+1：_法师能够跨层传送，但消耗_150%的充能_。\n\n_+2：_法师能够跨层传送，但消耗_117%的充能_。\n\n_+3：_法师能够跨层传送，且仅消耗_83%的充能_。\n\n_+4：_法师能够跨层传送，且仅消耗_50%的充能_。\n\n法师不能借助此能力离开封锁的楼层。" },
  'mind-form': { id: 'mind-form', icon: 181, maxPoints: 4, title: "智之位格", description: "牧师可以施放法术_智之位格_，消耗3点充能以使三位一体模拟牧师本局已使用的法杖或投武。\n\n_+1：_使用三位一体时，牧师会使用所选法杖或投武的_3级_效果。\n\n_+2：_使用三位一体时，牧师会使用所选法杖或投武的_4级_效果。\n\n_+3：_使用三位一体时，牧师会使用所选法杖或投武的_5级_效果。\n\n_+4：_使用三位一体时，牧师会使用所选法杖或投武的_6级_效果。\n\n三位一体同时只能模拟一种智之位格效果。" },
  'mnemonic-prayer': { id: 'mnemonic-prayer', icon: 173, maxPoints: 3, title: "祈愿诗篇", description: "_+1：_祭司可以施放法术_祈愿诗篇_，消耗1点充能以延长_3回合_盟友/敌人的增益/减益效果。\n\n_+2：_祭司可以施放法术_祈愿诗篇_，消耗1点充能以延长_4回合_盟友/敌人的增益/减益效果。\n\n_+3：_祭司可以施放法术_祈愿诗篇_，消耗1点充能以延长_5回合_盟友/敌人的增益/减益效果。\n\n祈愿诗篇施法不耗时。祈愿诗篇只能延长一次特定目标的增益或减益效果，并且不能延长来自护甲技能的增益效果。" },
  'monastic-vigor': { id: 'monastic-vigor', icon: 143, maxPoints: 3, title: "道心盎然", description: "_+1：_如果武僧拥有_100%的内力_，则各门武功会得到突破。\n\n_+2：_如果武僧拥有_80%的内力_，则各门武功会得到突破。\n\n_+3：_如果武僧拥有_60%的内力_，则各门武功会得到突破。\n\n当处于突破状态：\n-空振使用你的武器附魔。\n-凝神不消耗回合。\n-登云的冲刺距离+4。\n-盘龙造成的伤害+50%，可击退并击晕所有邻近的敌人。\n-冥思可缓慢回复20%的已损生命值并提供80%的伤害抗性。" },
  'mystical-charge': { id: 'mystical-charge', icon: 44, maxPoints: 3, title: "充能秘术", description: "_+1：_当战斗法师用魔杖近战击中敌人时，会获得相当于_0.5回合_的神器充能效果。\n\n_+2：_当战斗法师用魔杖近战击中敌人时，会获得相当于_1回合_的神器充能效果。\n\n_+3：_当战斗法师用魔杖近战击中敌人时，会获得相当于_1.5回合_的神器充能效果。" },
  'mystical-meal': { id: 'mystical-meal', icon: 68, maxPoints: 2, title: "秘术祭食", description: "_+1：_盗贼进食只花费1回合(食用备用口粮不花费回合)，并获得_3回合的神器充能_。\n\n_+2：_盗贼进食只花费1回合(食用备用口粮不花费回合)，并获得_5回合的神器充能_。\n\n这项天赋不能使丰饶之角对其本身充能。" },
  'natures-aid': { id: 'natures-aid', icon: 99, maxPoints: 2, title: "自然助力", description: "_+1：_视野内的植物的效果触发时，女猎手会获得_每3回合_衰减一次的0~2点树肤。\n\n_+2：_视野内的植物的效果触发时，女猎手会获得_每5回合_衰减一次的0~2点树肤。" },
  'natures-bounty': { id: 'natures-bounty', icon: 96, maxPoints: 2, title: "自然馈赠", description: "_+1：_女猎手在探索后续几层地牢时，可以于高草丛中找出隐藏的_4颗浆果_。\n\n_+2：_女猎手在探索后续几层地牢时，可以于高草丛中找出隐藏的_6颗浆果_。\n\n浆果可快速食用，能回复少量饱食度，还可能吃出一粒实用的种子。" },
  'natures-wrath': { id: 'natures-wrath', icon: 117, maxPoints: 4, title: "自然之怒", description: "_+1：_在自然之力的加持下，灵能弓的射击有_8%的概率_触发一个随机的有害植物效果。\n\n_+2：_在自然之力的加持下，灵能弓的射击有_17%的概率_触发一个随机的有害植物效果。\n\n_+3：_在自然之力的加持下，灵能弓的射击有_25%的概率_触发一个随机的有害植物效果。\n\n_+4：_在自然之力的加持下，灵能弓的射击有_33%的概率_触发一个随机的有害植物效果。\n\n可能触发的植物有：致盲草、烈焰花、冰冠花、断肠苔、风暴藤。" },
  'necromancers-minions': { id: 'necromancers-minions', icon: 48, maxPoints: 3, title: "怨灵爪牙", description: "_+1：_被灵魂标记的敌人死亡时，术士有_13%概率_将其唤起成为腐化的怨灵。\n\n_+2：_被灵魂标记的敌人死亡时，术士有_27%概率_将其唤起成为腐化的怨灵。\n\n_+3：_被灵魂标记的敌人死亡时，术士有_40%概率_将其唤起成为腐化的怨灵。" },
  'patient-strike': { id: 'patient-strike', icon: 130, maxPoints: 2, title: "沉稳一击", description: "_+1：_如果决斗家在进行一次近战攻击前进行等待，该次攻击将会造成_1~2点额外伤害_。\n_+2：_如果决斗家在进行一次近战攻击前进行等待，该次攻击将会造成_2点额外伤害_。" },
  'perfect-copy': { id: 'perfect-copy', icon: 89, maxPoints: 4, title: "完美克隆", description: "_+1：_暗影映像额外获得其主人_10%_的最大生命值。并且盗贼可以瞬间与_1格_距离以内的映像交换位置。\n\n_+2：_暗影映像额外获得其主人_20%_的最大生命值，并且盗贼可以瞬间与_2格_距离以内的映像交换位置。\n\n_+3：_暗影映像额外获得其主人_30%_的最大生命值，并且盗贼可以瞬间与_3格_距离以内的映像交换位置。\n\n_+4：_暗影映像额外获得其主人_40%_的最大生命值，并且盗贼可以瞬间与_4格_距离以内的映像交换位置。" },
  'point-blank': { id: 'point-blank', icon: 105, maxPoints: 3, title: "抵近射击", description: "_+1：_当女猎手在近战距离使用投掷武器或灵能弓时，精准修正从-50%提升至_-25%_。\n\n_+2：_当女猎手在近战距离使用投掷武器或灵能弓时，精准修正从-50%提升至_正常精准_。\n\n_+3：_当女猎手在近战距离使用投掷武器或灵能弓时，精准修正从-50%提升至_+25%_。\n\n注意，非近战距离使用投掷武器或灵能弓时，总是获得+50%的精准修正。" },
  'precise-assault': { id: 'precise-assault', icon: 137, maxPoints: 3, title: "精准打击", description: "_+1：_当决斗家使用了一个武技，她在5回合内的下一次近战攻击将具有_2倍精准_。\n\n_+2：_当决斗家使用了一个武技，她在5回合内的下一次近战攻击将具有_5倍精准_。\n\n_+3：_当决斗家使用了一个武技，她在5回合内的下一次近战攻击将具有_无限精准_。" },
  'projectile-momentum': { id: 'projectile-momentum', icon: 79, maxPoints: 3, title: "飞速投掷", description: "_+1：_处于逸动状态时，疾行者的投掷武器具有额外的_50%精准与15%伤害_。\n\n_+2：_处于逸动状态时，疾行者的投掷武器具有额外的_100%精准与30%伤害_。\n\n_+3：_处于逸动状态时，疾行者的投掷武器具有额外的_150%精准与45%伤害_。" },
  'projecting-blades': { id: 'projecting-blades', icon: 114, maxPoints: 4, title: "索敌飞刃", description: "_+1：_灵魂飞刃精准提升_25%_，最多能穿透_2格坚实地形_。\n\n_+2：_灵魂飞刃精准提升_50%_，最多能穿透_4格坚实地形_。\n\n_+3：_灵魂飞刃精准提升_75%_，最多能穿透_6格坚实地形_。\n\n_+4：_灵魂飞刃精准提升_100%_，最多能穿透_8格坚实地形_。" },
  'protective-shadows': { id: 'protective-shadows', icon: 67, maxPoints: 2, title: "暗影庇护", description: "_+1：_盗贼在隐形时，每_2回合_获得一点护盾，最多积累_3点_。\n\n_+2：_盗贼在隐形时，每_1回合_获得一点护盾，最多积累_5点_。" },
  'provoked-anger': { id: 'provoked-anger', icon: 2, maxPoints: 2, title: "受衅怒火", description: "_+1：_当 战士所获的任何护盾效果被伤害击碎时，他的下一次物理攻击将造成_3点额外伤害_。\n\n_+2：_当战士所获的任何护盾效果被伤害击碎时，他的下一次物理攻击将造成_5点额外伤害_。" },
  'ratforcements': { id: 'ratforcements', icon: 217, maxPoints: 4, title: "吱援部队", description: "_+1：_以自身为目标使用鼠化术会在身边_召唤1只_友军啮齿小鼠。\n\n_+2：_以自身为目标使用鼠化术会在身边_召唤2只_友军啮齿小鼠。\n\n_+3：_以自身为目标使用鼠化术会在身边_召唤3只_友军啮齿小鼠。\n\n_+4：_以自身为目标使用鼠化术会在身边_召唤4只_友军啮齿小鼠。" },
  'ratlomacy': { id: 'ratlomacy', icon: 216, maxPoints: 4, title: "外交鼠段", description: "_+1：_对被鼠化的敌人再次使用鼠化术会固化老鼠形态并将其永久转化为友军。\n\n_+2：_对被鼠化的敌人再次使用鼠化术会固化老鼠形态并将其永久转化为友军，并赋予其_2回合_的激素涌动。\n\n_+3：_对被鼠化的敌人再次使用鼠化术会固化老鼠形态并将其永久转化为友军，并赋予其_4回合_的激素涌动。\n\n_+4：_对被鼠化的敌人再次使用鼠化术会固化老鼠形态并将其永久转化为友军，并赋予其_6回合_的激素涌动。" },
  'ratsistance': { id: 'ratsistance', icon: 215, maxPoints: 4, title: "鼠手鼠脚", description: "_+1：_被鼠化的敌人造成的伤害会降低_10%_。\n\n_+2：_被鼠化的敌人造成的伤害会降低_19%_。\n\n_+3：_被鼠化的敌人造成的伤害会降低_27%_。\n\n_+4：_被鼠化的敌人造成的伤害会降低_35%_。" },
  'reactive-barrier': { id: 'reactive-barrier', icon: 51, maxPoints: 4, title: "反应屏障", description: "_+1：_每有一个角色受元素风暴影响，法师获得_2.5点护盾_，最多计算5个角色。\n\n_+2：_每有一个角色受元素风暴影响，法师获得_5点护盾_，最多计算6个角色。\n\n_+3：_每有一个角色受元素风暴影响，法师获得_7.5点护盾_，最多计算7个角色。\n\n_+4：_每有一个角色受元素风暴影响，法师获得_10点护盾_，最多计算8个角色。" },
  'recall-inscription': { id: 'recall-inscription', icon: 165, maxPoints: 2, title: "卷藏咒言", description: "_+1：_牧师可以施放法术_卷藏咒言_，以再次触发_10回合_内最近一次使用的符石或卷轴效果。\n\n_+2：_牧师可以施放法术_卷藏咒言_，以再次触发_300回合_内最近一次使用的符石或卷轴效果。\n\n卷藏咒言不能复制升级卷轴，充能消耗根据最近一次使用的物品变化而变化：符石2点充能、卷轴3点充能、秘卷4点充能。复制嬗变卷轴或嬗变/升级卷轴的符石/秘卷时，充能消耗还会翻倍。" },
  'rejuvenating-steps': { id: 'rejuvenating-steps', icon: 102, maxPoints: 2, title: "复春步伐", description: "_+1：_当女猎手踏上矮草或余烬时，它们会复生为高草，并立即被女猎手踩踏。这个天赋_有10回合的冷却时间_。\n\n_+2：_当女猎手踏上矮草或余烬时，它们会复生为高草，并立即被女猎手踩踏。这个天赋_有5回合的冷却时间_。\n\n若被动恢复效果被禁用或者英雄长时间内没有获得经验，此天赋只会生出枯草。" },
  'remote-beacon': { id: 'remote-beacon', icon: 56, maxPoints: 4, title: "彼方信标", description: "_+1：_法师可以在_4格_内的任意一处放置一个信标。\n\n_+2：_法师可以在_8格_内的任意一处放置一个信标。\n\n_+3：_法师可以在_12格_内的任意一处放置一个信标。\n\n_+4：_法师可以在_16格_内的任意一处放置一个信标。\n\n法师无法在其不可抵达的位置放置信标。" },
  'rogues-foresight': { id: 'rogues-foresight', icon: 72, maxPoints: 2, title: "盗贼直觉", description: "_+1：_当盗贼进入有隐藏房间的新楼层时，有_75%的概率察觉_该层有隐藏房间。\n\n_+2：_当盗贼进入有隐藏房间的新楼层时，有_100%的概率察觉_该层有隐藏房间。" },
  'runic-transference': { id: 'runic-transference', icon: 6, maxPoints: 2, title: "刻印转移", description: "_+1：_战士的破损纹章可以像携带一层升级一样携带_常见刻印_。\n\n_+2：_战士的破损纹章可以像携带一层升级一样携带_常见、强力或诅咒刻印_。\n\n破损纹章只能携带护甲贴附有纹章时刻在上面的刻印。" },
  'satiated-spells': { id: 'satiated-spells', icon: 160, maxPoints: 2, title: "圣餐礼文", description: "_+1：_进食会使牧师在下一次施法时为其提供_3点护盾_。\n\n_+2：_进食会使牧师在下一次施法时为其提供_5点护盾_。" },
  'scholars-intuition': { id: 'scholars-intuition', icon: 33, maxPoints: 2, title: "学者直觉", description: "_+1：_法师鉴定法杖的速度提升至原来的_3倍_。\n\n_+2：_法师能在_使用法杖时_将其直接鉴定。" },
  'searing-light': { id: 'searing-light', icon: 162, maxPoints: 2, title: "灼热之光", description: "_+1：_牧师对被_神导之光_施加光耀的敌人的物理攻击造成_3点额外伤害_。\n\n_+2：_牧师对被_神导之光_施加光耀的敌人的物理攻击造成_5点额外伤害_。" },
  'seer-shot': { id: 'seer-shot', icon: 106, maxPoints: 3, title: "探地之矢", description: "_+1：_当女猎手射箭击中地面时，会提供落点周围3x3的视野，_持续5回合_。这个天赋有20回合的冷却时间。\n\n_+2：_当女猎手射箭击中地面时，会提供落点周围3x3的视野，_持续10回合_。这个天赋有20回合的冷却时间。\n\n_+3：_当女猎手射箭击中地面时，会提供落点周围3x3的视野，_持续15回合_。这个天赋有20回合的冷却时间。" },
  'shadow-blade': { id: 'shadow-blade', icon: 87, maxPoints: 4, title: "影铸之刃", description: "_+1：_暗影映像获得其主人每回合伤害的_8%_，有_25%_概率使用主人武器的附魔。\n\n_+2：_暗影映像获得其主人每回合伤害的_16%_，有_50%_概率使用主人武器的附魔。\n\n_+3：_暗影映像获得其主人每回合伤害的_24%_，有_75%_概率使用主人武器的附魔。\n\n_+4：_暗影映像获得其主人每回合伤害的_32%_，有_100%_概率使用主人武器的附魔。" },
  'shadow-step': { id: 'shadow-step', icon: 83, maxPoints: 4, title: "烟幕潜行", description: "_+1：_盗贼隐形时，烟幕爆炸可以瞬间发动，并且充能花费会_降低16%_。隐形时的烟幕爆炸不会致盲敌人，也不会触发其他天赋。\n\n_+2：_盗贼隐形时，烟幕爆炸可以瞬间发动，并且充能花费会_降低30%_。隐形时的烟幕爆炸不会致盲敌人，也不会触发其他天赋。\n\n_+3：_盗贼隐形时，烟幕爆炸可以瞬间发动，并且充能花费会_降低41%_。隐形时的烟幕爆炸不会致盲敌人，也不会触发其他天赋。\n\n_+4：_盗贼隐形时，烟幕爆炸可以瞬间发动，并且充能花费会_降低50%_。隐形时的烟幕爆炸不会致盲敌人，也不会触发其他天赋。" },
  'shared-enchantment': { id: 'shared-enchantment', icon: 108, maxPoints: 3, title: "联动附魔", description: "_+1：_投掷武器_有33%概率_附带狙击手灵能弓上的附魔。\n\n_+2：_投掷武器_有67%概率_附带狙击手灵能弓上的附魔。\n\n_+3：_投掷武器_有100%概率_附带狙击手灵能弓上的附魔。\n\n无论投掷武器附有哪种附魔，均能正常触发灵能弓的附魔。" },
  'shared-upgrades': { id: 'shared-upgrades', icon: 109, maxPoints: 3, title: "联动升级", description: "当狙击手以一件已升级的投掷武器攻击时，其每级升级都会延长1回合狙击标记持续时间并增加16%特殊攻击伤害。\n\n_+1：_狙击手的投掷武器被限制为最多提供_2级_加成，以延长_2回合_狙击标记持续时间并增加_33%_特殊攻击伤害。\n\n_+2：_狙击手的投掷武器被限制为最多提供_4级_加成，以延长_4回合_狙击标记持续时间并增加_67%_特殊攻击伤害。\n\n_+3：_狙击手的投掷武器被限制为最多提供_6级_加成，以延长_6回合_狙击标记持续时间并增加_100%_特殊攻击伤害。" },
  'shield-battery': { id: 'shield-battery', icon: 40, maxPoints: 2, title: "储能护盾", description: "_+1：_法师能以自身为目标施法，将法杖的每点充能转化为_4%最大生命值_的护盾。\n\n_+2：_法师能以自身为目标施法，将法杖的每点充能转化为_6%最大生命值_的护盾。" },
  'shield-of-light': { id: 'shield-of-light', icon: 163, maxPoints: 2, title: "神圣护盾", description: "_+1：_牧师可以施放法术_神圣护盾_，消耗1点充能以立即获得在5回合内仅对指定目标有效的_2~4点护甲_。\n\n_+2：_牧师可以施放法术_神圣护盾_，消耗1点充能以立即获得在5回合内仅对指定目标有效的_3~6点护甲_。" },
  'shielding-dew': { id: 'shielding-dew', icon: 112, maxPoints: 3, title: "露水护体", description: "_+1：_当守望者生命值满时，拾取露珠可以为守望者提供护盾，上限为守望者_20%的最大生命值_。\n\n_+2：_当守望者生命值满时，拾取露珠可以为守望者提供护盾，上限为守望者_40%的最大生命值_。\n\n_+3：_当守望者生命值满时，拾取露珠可以为守望者提供护盾，上限为守望者_60%的最大生命值_。" },
  'shock-force': { id: 'shock-force', icon: 22, maxPoints: 4, title: "强力冲击", description: "_+1：_震地冲击伤害增加_20%_，有_25%_概率将目标击晕而非残废。\n\n_+2：_震地冲击伤害增加_40%_，有_50%_概率将目标击晕而非残废。\n\n_+3：_震地冲击伤害增加_60%_，有_75%_概率将目标击晕而非残废。\n\n_+4：_震地冲击伤害增加_80%_，有_100%_概率将目标击晕而非残废。" },
  'shrug-it-off': { id: 'shrug-it-off', icon: 24, maxPoints: 4, title: "痛觉阈值", description: "_+1：_战士在苦痛坚忍中的减伤由50%提升至_60%_。\n\n_+2：_战士在苦痛坚忍中的减伤由50%提升至_68%_。\n\n_+3：_战士在苦痛坚忍中的减伤由50%提升至_74%_。\n\n_+4：_战士在苦痛坚忍中的减伤由50%提升至_80%_。" },
  'silent-steps': { id: 'silent-steps', icon: 71, maxPoints: 2, title: "无声步伐", description: "_+1：_盗贼不会惊醒_距其3格或更远的敌人_。\n\n_+2：_盗贼不会惊醒_未与其相邻的敌人_。" },
  'soul-eater': { id: 'soul-eater', icon: 46, maxPoints: 3, title: "噬魂秘法", description: "_+1：_灵魂标记单位受到的每点物理伤害都会提供_0.33回合_饥饿值；被灵魂标记的敌人死亡时，术士有_10%概率_触发进食特效。\n\n_+2：_灵魂标记单位受到的每点物理伤害都会提供_0.67回合_饥饿值；被灵魂标记的敌人死亡时，术士有_20%概率_触发进食特效。\n\n_+3：_灵魂标记单位受到的每点物理伤害都会提供_1回合_饥饿值；被灵魂标记的敌人死亡时，术士有_30%概率_触发进食特效。" },
  'soul-siphon': { id: 'soul-siphon', icon: 47, maxPoints: 3, title: "灵魂分食", description: "_+1：_其他单位造成的物理伤害会以_13%效率_触发术士的灵魂标记。\n\n_+2：_其他单位造成的物理伤害会以_27%效率_触发术士的灵魂标记。\n\n_+3：_其他单位造成的物理伤害会以_40%效率_触发术士的灵魂标记。" },
  'speedy-stealth': { id: 'speedy-stealth', icon: 80, maxPoints: 3, title: "无人之境", description: "_+1：_疾行者在隐形时，每回合获得2层动量。\n\n_+2：_除获得+1的增益外，当疾行者隐形时，逸动效果持续的回合数不会下降。\n\n_+3：_除获得+1，+2的增益外，当疾行者隐形时，不论其是否处于逸动状态，他的移动速度都会翻倍。" },
  'spirit-blades': { id: 'spirit-blades', icon: 115, maxPoints: 4, title: "灵能飞刃", description: "_+1：_灵魂飞刃有_30%_的概率额外使用灵能弓的附魔。\n\n_+2：_灵魂飞刃有_60%_的概率额外使用灵能弓的附魔。\n\n_+3：_灵魂飞刃有_90%_的概率额外使用灵能弓的附魔。\n\n_+4：_灵魂飞刃有_100%_的概率额外使用灵能弓的附魔，且每种附魔都获得_10%的附魔强化_。" },
  'spirit-form': { id: 'spirit-form', icon: 182, maxPoints: 4, title: "魂之位格", description: "牧师可以施放法术_魂之位格_，消耗4点充能以使三位一体模拟牧师本局已鉴定的戒指或神器(神圣法典除外)。\n\n_+1：_使用三位一体时，牧师会获得所选戒指的_1级_效果20回合或使用所选神器的_4级_效果。\n\n_+2：_使用三位一体时，牧师会获得所选戒指的_2级_效果20回合或使用所选神器的_6级_效果。\n\n_+3：_使用三位一体时，牧师会获得所选戒指的_3级_效果20回合或使用所选神器的_8级_效果。\n\n_+4：_使用三位一体时，牧师会获得所选戒指的_4级_效果20回合或使用所选神器的_10级_效果。\n\n三位一体同时只能模拟一种魂之位格效果。通过三位一体使用神器时效果与护甲充能消耗因神器而异。" },
  'stasis': { id: 'stasis', icon: 185, maxPoints: 4, title: "星界投射", description: "牧师可以施放法术_星界投射_，消耗2点充能以凝滞强化盟友。该法术会将盟友临时移出地牢，并保留其包括万物一心在内的所有增益效果的剩余时间。当法术效果结束时盟友会在你附近再次出现。该法术可被无消耗地立即再次施放，以提前结束法术效果。该法术对无法移动的盟友也会生效，但无法将其跨层移动。\n\n_+1：_凝滞状态最多持续_60回合_。\n\n_+2：_凝滞状态最多持续_90回合_。\n\n_+3：_凝滞状态最多持续_120回合_。\n\n_+4：_凝滞状态最多持续_150回合_。\n\n当有盟友处于凝滞状态时，牧师还可施放光灵召唤以再次召唤盟友，或施放血色羁绊以使盟友提前获得法术效果。然而，凝滞状态下的盟友无法从血色羁绊的法术效果中获得效益。" },
  'strengthening-meal': { id: 'strengthening-meal', icon: 128, maxPoints: 2, title: "强健一餐", description: "_+1：_进食会使决斗家接下来对敌人造成的_2次物理攻击_增加3点额外伤害。\n\n_+2：_进食会使决斗家接下来对敌人造成的_3次物理攻击_增加3点额外伤害。" },
  'striking-force': { id: 'striking-force', icon: 149, maxPoints: 4, title: "强力打击", description: "_+1：_元素打击的效果强度提升_30%_。\n\n_+2：_元素打击的效果强度提升_60%_。\n\n_+3：_元素打击的效果强度提升_90%_。\n\n_+4：_元素打击的效果强度提升_120%_。" },
  'striking-wave': { id: 'striking-wave', icon: 21, maxPoints: 4, title: "复合震波", description: "_+1：_使用震地冲击时，有_30%_概率使用附魔与连击等攻击效果。\n\n_+2：_使用震地冲击时，有_60%_概率使用附魔与连击等攻击效果。\n\n_+3：_使用震地冲击时，有_90%_概率使用附魔与连击等攻击效果。\n\n_+4：_使用震地冲击时，有_100%_概率使用附魔与连击等攻击效果，且获得_20%的附魔强化_。" },
  'strongman': { id: 'strongman', icon: 10, maxPoints: 3, title: "力大无穷", description: "_+1：_战士的力量提升_8%_，向下取整。\n\n_+2：_战士的力量提升_13%_，向下取整。\n\n_+3：_战士的力量提升_18%_，向下取整。" },
  'sucker-punch': { id: 'sucker-punch', icon: 66, maxPoints: 2, title: "阴险打击", description: "_+1：_初次伏击一名敌人时盗贼将造成_1~2点额外伤害_。\n\n_+2：_初次伏击一名敌人时盗贼将造成_2点额外伤害_。" },
  'sunray': { id: 'sunray', icon: 166, maxPoints: 2, title: "阳炎射线", description: "_+1：_牧师可以施放法术_阳炎射线_，消耗1点充能造成_4~8_点伤害并使目标失明_4回合_。\n\n_+2：_牧师可以施放法术_阳炎射线_，消耗1点充能造成_6~12_点伤害并使目标失明_6回合_。\n\n阳炎射线只能致盲目标一次，但若目标已被阳炎射线致盲则会以麻痹代之。阳炎射线必定对恶魔和亡灵敌人造成最大伤害。" },
  'survivalists-intuition': { id: 'survivalists-intuition', icon: 97, maxPoints: 2, title: "生存直觉", description: "_+1：_女猎手鉴定投掷武器的速度提升至原来的_3倍_。\n\n_+2：_女猎手能在_使用投掷武器击中敌人时_将其直接鉴定。" },
  'sustained-retribution': { id: 'sustained-retribution', icon: 23, maxPoints: 4, title: "持续反击", description: "_+1：_反击由一次额外伤害100%的攻击变为_2次_额外伤害_115%_的攻击。\n\n_+2：_反击由一次额外伤害100%的攻击变为_3次_额外伤害_130%_的攻击。\n\n_+3：_反击由一次额外伤害100%的攻击变为_4次_额外伤害_145%_的攻击。\n\n_+4：_反击由一次额外伤害100%的攻击变为_5次_额外伤害_160%_的攻击。" },
  'swift-equip': { id: 'swift-equip', icon: 136, maxPoints: 2, title: "迅疾配装", description: "_+1：_决斗家每20回合可以瞬时更换_一次_装备的武器。\n\n_+2：_决斗家每20回合可以瞬时更换_两次_装备的武器。\n\n当决斗家获得此天赋，且其不处于冷却时间时，点击快捷栏中的未装备武器时会瞬时装备。" },
  'swift-spirit': { id: 'swift-spirit', icon: 121, maxPoints: 4, title: "疾风之魄", description: "_+1：_飞鹰的移动速度由每回合2格提升至_2.5格_，必定闪避其遭到的前_2次攻击_。\n\n_+2：_飞鹰的移动速度由每回合2格提升至_3格_，必定闪避其遭到的前_4次攻击_。\n\n_+3：_飞鹰的移动速度由每回合2格提升至_3.5格_，必定闪避其遭到的前_6次攻击_。\n\n_+4：_飞鹰的移动速度由每回合2格提升至_4格_，必定闪避其遭到的前_8次攻击_。" },
  'telefrag': { id: 'telefrag', icon: 55, maxPoints: 4, title: "传送挤压", description: "_+1：_当法师传送回信标与另一角色发生碰撞时，法师对其造成_10~15点_伤害，但自己会受到_5点伤害_。\n\n_+2：_当法师传送回信标与另一角色发生碰撞时，法师对其造成_20~30点_伤害，但自己会受到_10点伤害_。\n\n_+3：_当法师传送回信标与另一角色发生碰撞时，法师对其造成_30~45点_伤害，但自己会受到_15点伤害_。\n\n_+4：_当法师传送回信标与另一角色发生碰撞时，法师对其造成_40~60点_伤害，但自己会受到_20点伤害_。\n\n玩家不会死于自伤，且该伤害可由魔法抵抗效果减免。" },
  'thiefs-intuition': { id: 'thiefs-intuition', icon: 65, maxPoints: 2, title: "窃贼直觉", description: "_+1：_盗贼鉴定戒指的速度提升至原来的_2倍_，且能在_装备戒指时_鉴定其种类。\n\n_+2：_盗贼能在_装备戒指时_将其直接鉴定，且能在_拾取戒指时_鉴定其种类。" },
  'twin-upgrades': { id: 'twin-upgrades', icon: 140, maxPoints: 3, title: "伴生强化", description: "_+1：_如果勇士所双持的武器，其中一把等级较低且阶数比另一把_低出至少2阶_，则将其等级加强至与另一把相同。\n\n_+2：_如果勇士所双持的武器，其中一把等级较低且阶数比另一把_低出至少1阶_，则将其等级加强至与另一把相同。\n\n_+3：_如果勇士所双持的武器，其中一把等级较低且阶数_不高于_另一把，则将其等级加强至与另一把相同。" },
  'unencumbered-spirit': { id: 'unencumbered-spirit', icon: 142, maxPoints: 3, title: "无羁之魂", description: "_+1：_每使用一件_3阶及以下_的装备，武僧获取的内力就会_+50%_。\n\n_+2：_每使用一件_2阶及以下_的装备，武僧获取的内力就会_+75%_。3阶装备收益不变。\n\n_+3：_每使用一件_1阶_的装备，武僧获取的内力就会_+100%_。2，3阶装备收益不变。她还会免费获得一件布甲与一副镶钉手套。\n\n注意，使用赤手空拳或武力之戒攻击时该天赋无收益。" },
  'varied-charge': { id: 'varied-charge', icon: 139, maxPoints: 3, title: "异技充能", description: "_+1：_当勇士分别使用了两种不同的武技时，她将立即获得_0.17点武技充能_。使用两种武技间隔的回合数没有限制。\n\n_+2：_当勇士分别使用了两种不同的武技时，她将立即获得_0.33点武技充能_。使用两种武技间隔的回合数没有限制。\n\n_+3：_当勇士分别使用了两种不同的武技时，她将立即获得_0.5点武技充能_。使用两种武技间隔的回合数没有限制。" },
  'veterans-intuition': { id: 'veterans-intuition', icon: 1, maxPoints: 2, title: "老兵直觉", description: "_+1：_战士鉴定武器的速度提升至原来的_1.75倍_，鉴定护甲的速度提升至原来的_2.5倍_。\n\n_+2：_战士鉴定武器的速度提升至原来的_2.5倍_，且能在_装备护甲时_将其直接鉴定。" },
  'wall-of-light': { id: 'wall-of-light', icon: 176, maxPoints: 3, title: "神圣屏障", description: "_+1：_圣骑士可以施放法术_神圣屏障_，消耗3点充能以在圣骑士面前创造一面持续20回合，_3格宽_，可击退敌人的坚固墙壁。\n\n_+2：_圣骑士可以施放法术_神圣屏障_，消耗3点充能以在圣骑士面前创造一面持续20回合，_5格宽_，可击退敌人的坚固墙壁。\n\n_+3：_圣骑士可以施放法术_神圣屏障_，消耗3点充能以在圣骑士面前创造一面持续20回合，_7格宽_，可击退敌人的坚固墙壁。\n\n神圣屏障可被正向或斜向施放，同时只能存在一面屏障。" },
  'wand-preservation': { id: 'wand-preservation', icon: 38, maxPoints: 2, title: "法杖回收", description: "_+1：_当法师将新的法杖注入魔杖时，旧法杖会被回收为0级法杖，_但仅能执行一次法杖回收_。\n\n_+2：_当法师将新的法杖注入魔杖时，旧法杖会被回收为0级法杖，_英雄每升一级就能执行一次法杖回收_。" },
  'weapon-recharging': { id: 'weapon-recharging', icon: 134, maxPoints: 2, title: "武器充能", description: "_+1：_决斗家在处于法杖或神器充能状态时，每_15回合_恢复1点武技充能。\n\n_+2：_决斗家在处于法杖或神器充能状态时，每_10回合_恢复1点武技充能。" },
  'wide-search': { id: 'wide-search', icon: 70, maxPoints: 2, title: "广域搜索", description: "_+1：_盗贼的搜索范围由方形5x5增幅至_圆形7x7_。\n\n_+2：_盗贼的搜索范围由方形5x5增幅至_方形7x7_。" },
  'wild-momentum': { id: 'wild-momentum', icon: 118, maxPoints: 4, title: "自然飞矢", description: "_+1：_使用灵能弓射杀一名敌人时，延长_1回合_自然之力，最多延长_2回合_。\n\n_+2：_使用灵能弓射杀一名敌人时，延长_2回合_自然之力，最多延长_4回合_。\n\n_+3：_使用灵能弓射杀一名敌人时，延长_3回合_自然之力，最多延长_6回合_。\n\n_+4：_使用灵能弓射杀一名敌人时，延长_4回合_自然之力，最多延长_8回合_。" },
  'wild-power': { id: 'wild-power', icon: 52, maxPoints: 4, title: "狂野魔力", description: "_+1：_释放狂野魔法时，法杖会被视为具有额外_2或3级_，最多可提升至_+4_。\n\n_+2：_释放狂野魔法时，法杖会被视为具有额外_3级_，最多可提升至_+5_。\n\n_+3：_释放狂野魔法时，法杖会被视为具有额外_3或4级_，最多可提升至_+6_。\n\n_+4：_释放狂野魔法时，法杖会被视为具有额外_4级_，最多可提升至_+7_。" },
})

export const CLASS_TALENT_TIERS: Readonly<Record<HeroClass, readonly (readonly TalentId[])[]>> = Object.freeze({
  warrior: Object.freeze([
    Object.freeze(['hearty-meal', 'veterans-intuition', 'provoked-anger', 'iron-will'] as const),
    Object.freeze(['iron-stomach', 'liquid-willpower', 'runic-transference', 'lethal-momentum', 'improvised-projectiles'] as const),
    Object.freeze(['hold-fast', 'strongman'] as const),
  ] as const),
  mage: Object.freeze([
    Object.freeze(['empowering-meal', 'scholars-intuition', 'lingering-magic', 'backup-barrier'] as const),
    Object.freeze(['energizing-meal', 'inscribed-power', 'wand-preservation', 'arcane-vision', 'shield-battery'] as const),
    Object.freeze(['desperate-power', 'ally-warp'] as const),
  ] as const),
  rogue: Object.freeze([
    Object.freeze(['cached-rations', 'thiefs-intuition', 'sucker-punch', 'protective-shadows'] as const),
    Object.freeze(['mystical-meal', 'inscribed-stealth', 'wide-search', 'silent-steps', 'rogues-foresight'] as const),
    Object.freeze(['enhanced-rings', 'light-cloak'] as const),
  ] as const),
  huntress: Object.freeze([
    Object.freeze(['natures-bounty', 'survivalists-intuition', 'followup-strike', 'natures-aid'] as const),
    Object.freeze(['invigorating-meal', 'liquid-nature', 'rejuvenating-steps', 'heightened-senses', 'durable-projectiles'] as const),
    Object.freeze(['point-blank', 'seer-shot'] as const),
  ] as const),
  duelist: Object.freeze([
    Object.freeze(['strengthening-meal', 'adventurers-intuition', 'patient-strike', 'aggressive-barrier'] as const),
    Object.freeze(['focused-meal', 'liquid-agility', 'weapon-recharging', 'lethal-haste', 'swift-equip'] as const),
    Object.freeze(['precise-assault', 'deadly-followup'] as const),
  ] as const),
  cleric: Object.freeze([
    Object.freeze(['satiated-spells', 'holy-intuition', 'searing-light', 'shield-of-light'] as const),
    Object.freeze(['enlightening-meal', 'recall-inscription', 'sunray', 'divine-sense', 'bless'] as const),
    Object.freeze(['cleanse', 'light-reading'] as const),
  ] as const),
})

export const SUBCLASS_TALENT_TIERS: Readonly<Record<SubclassId, readonly TalentId[]>> = Object.freeze({
  berserker: Object.freeze(['endless-rage', 'deathless-fury', 'enraged-catalyst'] as const),
  gladiator: Object.freeze(['cleave', 'lethal-defense', 'enhanced-combo'] as const),
  battlemage: Object.freeze(['empowered-strike', 'mystical-charge', 'excess-charge'] as const),
  warlock: Object.freeze(['soul-eater', 'soul-siphon', 'necromancers-minions'] as const),
  assassin: Object.freeze(['enhanced-lethality', 'assassins-reach', 'bounty-hunter'] as const),
  freerunner: Object.freeze(['evasive-armor', 'projectile-momentum', 'speedy-stealth'] as const),
  sniper: Object.freeze(['farsight', 'shared-enchantment', 'shared-upgrades'] as const),
  warden: Object.freeze(['durable-tips', 'barkskin', 'shielding-dew'] as const),
  champion: Object.freeze(['varied-charge', 'twin-upgrades', 'combined-lethality'] as const),
  monk: Object.freeze(['unencumbered-spirit', 'monastic-vigor', 'combined-energy'] as const),
  priest: Object.freeze(['holy-lance', 'hallowed-ground', 'mnemonic-prayer'] as const),
  paladin: Object.freeze(['lay-on-hands', 'aura-of-protection', 'wall-of-light'] as const),
} as const)

export const TALENT_TIER_THRESHOLDS: readonly number[] = Object.freeze([0, 2, 7, 13, 21, 31])
