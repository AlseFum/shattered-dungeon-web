import { MOB_DEFINITIONS_MAP } from '../../game/content'

export interface MobStatLine { readonly label: string; readonly value: string }

/** Read-only Bestiary stat lines from the ported mob definition. */
export function mobStatLines(typeId: string): MobStatLine[] {
  const mob = MOB_DEFINITIONS_MAP.get(typeId as never)
  if (!mob || mob.kind !== 'mob') return []
  return [
    { label: '生命', value: `${mob.hp}/${mob.ht}` },
    { label: '攻击', value: `${mob.damageMin}–${mob.damageMax}` },
    { label: '防御', value: String(mob.defenseSkill) },
    { label: '命中', value: String(mob.attackSkill) },
    { label: '经验', value: String(mob.experience) },
    { label: '速度', value: String(mob.speed) },
  ]
}
