/*
 * `Trinket.statsDesc()` text for WndInfoItem.
 *
 * Uses the ported trinket helpers so the numbers match gameplay formulas. The
 * zh strings are the pinned `items.trinkets.<class>.stats_desc` templates.
 * Trinkets whose statsDesc needs hero state that this projection does not have
 * (ParchmentScrap, VialOfBlood) return null and keep the plain description.
 */
import { ITEM_IDS } from '../../game/content-ids'
import {
  chaoticCenserAverageTurnsUntilGas,
  crackedSpyglassExtraLootChance,
  dimensionalSundialEnemySpawnMultiplierDaytime,
  dimensionalSundialEnemySpawnMultiplierNighttime,
  exoticCrystalsConsumableChance,
  eyeOfNewtMindVisionRange,
  eyeOfNewtVisionRangeMultiplier,
  ferretTuftEvasionMultiplier,
  mimicToothEbonyMimicChance,
  mimicToothMimicChanceMultiplier,
  mossyClumpOverrideNormalLevelChance,
  parchmentScrapCurseChanceMultiplier,
  parchmentScrapEnchantChanceMultiplier,
  petrifiedSeedGrassLootMultiplier,
  petrifiedSeedStoneInsteadOfSeedChance,
  ratSkullExoticChanceMultiplier,
  saltCubeHealthRegenMultiplier,
  saltCubeHungerGainMultiplier,
  shardOfOblivionPassiveIdDisabled,
  thirteenLeafCloverDamagePercentages,
  trapMechanismOverrideNormalLevelChance,
  trapMechanismRevealHiddenTrapChance,
  vialOfBloodMaxHealPerTurn,
  vialOfBloodTotalHealMultiplier,
  wondrousResinExtraCurseChance,
  wondrousResinPositiveCurseChance,
} from '../../game/trinkets'

/** `Messages.decimalFormat("#.##", value)`: up to two decimals, no trailing 0. */
function decimal(value: number): string {
  return String(Number(value.toFixed(2)))
}

/** `(int)(100 * chance)` used by the upstream `%d%%` templates. */
function percentInt(value: number): string {
  return String(Math.trunc(100 * value))
}

/** `decimalFormat("#.##", 100 * fraction)` used by the `%s%%` templates. */
function percentDecimal(fraction: number): string {
  return decimal(100 * fraction)
}

export function trinketStatsText(typeId: string, level: number, heroMaxHp = 0): string | null {
  const current = Math.max(0, Math.trunc(level))
  switch (typeId) {
    case ITEM_IDS.crackedSpyglass: {
      const chance = crackedSpyglassExtraLootChance(current)
      if (chance >= 1) {
        return `在当前等级下，这件饰物会有_100%_的概率在除Boss层以外的每层额外生成一件隐藏物品，并有_${percentDecimal(chance - 1)}%_的概率再额外生成一件隐藏物品。`
      }
      return `在当前等级下，这件饰物会有_${percentDecimal(chance)}%_的概率在除Boss层以外的每层额外生成一件隐藏物品。`
    }
    case ITEM_IDS.ferretTuft:
      return `在当前等级下，这件饰物会提升所有单位 _${percentDecimal(ferretTuftEvasionMultiplier(current) - 1)}%_的闪避。`
    case ITEM_IDS.eyeOfNewt:
      return `在当前等级下，这件饰物会降低你_${percentDecimal(1 - eyeOfNewtVisionRangeMultiplier(current))}%_的视距，但也会使你获得对_${eyeOfNewtMindVisionRange(current)}_格范围内敌人的灵视感知。`
    case ITEM_IDS.mimicTooth:
      return `在当前等级下，这件饰物会使所有类型的宝箱怪的出现频率变为原频率的_${decimal(mimicToothMimicChanceMultiplier(current))}倍_，并使宝箱怪更难以识别，而其掉落的战利品也会更加丰厚。此外，每层地牢还会有_${percentDecimal(mimicToothEbonyMimicChance(current))}%_的概率额外带有一个隐藏的黑檀宝箱怪。`
    case ITEM_IDS.mossyClump:
      return `在当前等级下，这件饰物会使_${percentInt(mossyClumpOverrideNormalLevelChance(current))}%_的无氛围楼层获得流水或草木氛围。\n\n这件饰物升级所消耗的炼金能量较多。`
    case ITEM_IDS.trapMechanism:
      return `在当前等级下，这件饰物会使_${percentInt(trapMechanismOverrideNormalLevelChance(current))}%_的无氛围楼层获得陷阱或深渊氛围。此外，地牢中_${percentInt(trapMechanismRevealHiddenTrapChance(current))}%_的隐藏陷阱会变得可见。`
    case ITEM_IDS.petrifiedSeed:
      return `在当前等级下，这件饰物会有_${percentDecimal(petrifiedSeedStoneInsteadOfSeedChance(current))}%_的概率使被践踏的高草掉落符石而非种子，还会使高草掉落物品的概率提升_${percentDecimal(petrifiedSeedGrassLootMultiplier(current) - 1)}%_。`
    case ITEM_IDS.ratSkull:
      return `在当前等级下，这件饰物会使稀有敌人的出现频率变为原频率的_${Math.trunc(ratSkullExoticChanceMultiplier(current))}倍_。然而，头骨对水晶宝箱怪与装甲石像效果减半。`
    case ITEM_IDS.saltCube:
      return `在当前等级下，这件饰物会增加你_${percentDecimal(1 / saltCubeHungerGainMultiplier(current) - 1)}%_的饥饿所需时间，但也会降低你_${percentDecimal(1 - saltCubeHealthRegenMultiplier(current))}%_的生命回复速率，若楼层已被封锁则上述效果无效。`
    case ITEM_IDS.shardOfOblivion:
      if (!shardOfOblivionPassiveIdDisabled(current)) return null
      return `在当前等级下，这件饰物会使你每装备或使用一件未鉴定装备就提升20%敌人掉落战利品的概率，效益上限为_${current + 1}_件未鉴定装备。碎片还会阻止你自动鉴定装备，但能用于手动鉴定已就绪的物品。`
    case ITEM_IDS.thirteenLeafClover: {
      const percentages = thirteenLeafCloverDamagePercentages(current)
      return `在当前等级下，这件饰物会使你有_${percentages.max}%_的概率造成最大伤害，而有_${percentages.min}%_的概率造成最小伤害。`
    }
    case ITEM_IDS.vialOfBlood: {
      const maxHeal = heroMaxHp > 0 ? vialOfBloodMaxHealPerTurn(current, heroMaxHp) : null
      return `在当前等级下，这件饰物会提升你从治疗药剂、水袋或生命之泉获得的治疗总量_${percentDecimal(vialOfBloodTotalHealMultiplier(current) - 1)}%_。但治疗速度也会更为迟滞，每回合最多回复_${maxHeal ?? '随英雄等级提升'}点_生命值。`
    }
    case ITEM_IDS.wondrousResin:
      return `在当前等级下，这件饰物会有_${percentDecimal(wondrousResinPositiveCurseChance(current))}%_的概率迫使诅咒法杖效果变得无害或有益，还会有_${percentDecimal(wondrousResinExtraCurseChance(current))}%_的概率使无诅咒的法杖施放一次额外的无害或有益的诅咒法杖效果。\n\n这件饰物升级所消耗的炼金能量较多。`
    case ITEM_IDS.exoticCrystals:
      return `在当前等级下，这件饰物会使_${percentDecimal(exoticCrystalsConsumableChance(current))}%_的药剂、卷轴转化为其对应的合剂、秘卷。转化不会影响力量药剂，升级卷轴与为解决特殊房间提供帮助而生成的物品。`
    case ITEM_IDS.dimensionalSundial: {
      const day = Math.round(100 * (1 - dimensionalSundialEnemySpawnMultiplierDaytime(current)))
      const night = Math.round(100 * (dimensionalSundialEnemySpawnMultiplierNighttime(current) - 1))
      return `在当前等级下，这件饰物会在昼间(8:00~20:00)降低_${day}%_的敌人生成速率并在夜间(20:00~8:00)提升_${night}%_的敌人生成速率。`
    }
    case ITEM_IDS.chaoticCenser: {
      const average = chaoticCenserAverageTurnsUntilGas(current)
      return `在当前等级下，这件饰物会每经_${Math.round(average)}_±回合在敌人附近生成一团有害气体。气体只会在敌人存在时生成。饰物的等级越高，稀有而强力的气体生成的可能性越高。`
    }
    case ITEM_IDS.parchmentScrap:
      return `在当前等级下，这件饰物会使附魔与刻印的出现频率变为原频率的_${Math.trunc(parchmentScrapEnchantChanceMultiplier(current))}倍_，而武器与护甲的诅咒的出现频率变为原频率的_${decimal(parchmentScrapCurseChanceMultiplier(current))}倍_。法杖、戒指与神器的诅咒不受影响。\n\n这件饰物升级所消耗的炼金能量较多。`
    default:
      return null
  }
}
