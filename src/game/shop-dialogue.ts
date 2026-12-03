/*
 *
 * `Shopkeeper.chatText()` depth/class dialogue copied from the pinned upstream
 * Chinese message bundle:
 * core/src/main/assets/messages/actors/actors_zh.properties
 * (talk_prison_intro / talk_prison_<class> / talk_caves / talk_city / talk_halls).
 * Shop floors are 6/11/16, so halls is included for completeness only.
 */
import type { HeroClass } from './contracts'

const PRISON_INTRO = '我这有你成功冒险所需的一切东西！'

const PRISON_CLASS: Readonly<Record<HeroClass, string>> = Object.freeze({
  warrior: '你的那个纹章挺有意思的嘛，它们通常来讲都是一整个的。难不成你是一位蒙受了耻辱的英雄，还是别的什么人物？好啦，不管你做了些什么，都与我无关。我只对你的金币感兴趣。',
  mage: '嘻嘻，我想我在城里的什么地方有见过你的通缉令。在逃亡对吧？哦？你说你是无辜的，真的吗？行行行...放轻松，比起举报你，我还有更值得做的事情。但也许你应该消费消费以确保这一点？',
  rogue: '你是盗贼公会指派来清理这片区域的吗？不是？只是来购物的？你能来到这说明你确实杀了几个怪物，但别指望我会因此给你打折。我已经交足了保护费，但也没怎么见你们在这护我周全。',
  huntress: '小姐，这似乎不是你该待的地方。狭窄的地牢走廊想来不如城镇大厅或者市郊森林那样宽敞，不是吗？嘿嘿，哦，请别在意我这碎嘴巴，为什么不买点东西呢？',
  duelist: '哇偶，这不是闯荡天下的大英雄嘛！如果你在尝试着拯救又一个小镇，那我只能说祝你好运了。毕竟这里的危机可比土匪帮派什么的糟糕多了。当然，我相信你会比任何人做得更棒，只是千万别死在我的店门口。',
  cleric: '哦您好陛下，或许现在该尊称您为“圣上”了？呵呵，无论如何这可不是您这种大人物该来的地方，要是您也殡天了恐怕您的臣民们会心碎的吧。想必您手头肯定不缺世俗钱财，为何不买点东西以防万一呢？',
})

const CAVES = '花钱，你才能活得更久。\n\n哦，如果你看到那个巨魔铁匠，代我向他问好。顺便提醒这个笨蛋，他上周从我这买锤子的钱还没结清呢！'
const CITY = '我的货可以保你平安。\n\n...另外，劳烦您别在这瞎晃悠。我花了很长很长时间才让这里的怪物离我远点，可不希望你把麻烦惹回来！'
const HALLS = '嘿，那边那位！我为恶魔猎人提供特别优惠！\n\n哦还有，在下面可要当心！底下的恶魔比宝库里那些守卫还难缠，而且这一次可没有逃脱棱晶帮你咯。你要是死了就没法回来消费啦！;)\n\n那些恶魔都和我一样吗？嘿嘿，并不。我只是个小角色，算不上能打，况且我还保全了自由意志。下面那些恶魔都比我猛得多，并且它们都受奴役于...呃...总之，你在下面当心点吧。'

/** `Shopkeeper.chatText()`: depth buckets with the hero-class prison variant. */
export function shopkeeperDialogue(depth: number, heroClass: HeroClass): string {
  if (depth >= 21) return HALLS
  if (depth >= 16) return CITY
  if (depth >= 11) return CAVES
  return `${PRISON_INTRO}\n\n${PRISON_CLASS[heroClass]}`
}
