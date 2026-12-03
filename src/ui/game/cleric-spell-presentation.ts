/*
 * Presentation-only projection for the three tier-1 cleric spells that have a
 * real engine implementation (GuidingLight, HolyWeapon, HolyWard).
 *
 * Pinned upstream (57a4e06a4caf162446d1c28caa7983f0493fecf0):
 *   actors/hero/spells/ClericSpell.java        tier-1 list
 *   actors/hero/spells/GuidingLight.java       targeting / charge
 *   actors/hero/spells/HolyWeapon.java         instant self cast
 *   actors/hero/spells/HolyWard.java           instant self cast
 *   items/artifacts/HolyTome.java              charge / chargeCap
 *
 * The projection never applies an effect and never spends a charge: clicking a
 * spell dispatches the same command the headless adapter uses, so the engine
 * remains the only authority for targeting, cost and the rejection message.
 */
import type { ItemState, WorldState } from '../../game/contracts'
import { CLERIC_SPELLS } from '../../game/cleric-spells'

export const CLERIC_BASIC_SPELL_IDS = ['guiding-light', 'holy-weapon', 'holy-ward'] as const

export type ClericBasicSpellId = (typeof CLERIC_BASIC_SPELL_IDS)[number]

export interface ClericBasicSpellView {
  readonly id: ClericBasicSpellId
  readonly name: string
  /** `TargetedClericSpell` needs a map cell; plain `ClericSpell` is self-only. */
  readonly needsTarget: boolean
}

export function clericBasicSpellViews(): readonly ClericBasicSpellView[] {
  return CLERIC_BASIC_SPELL_IDS.map(id => ({
    id,
    name: CLERIC_SPELLS[id].displayName,
    needsTarget: CLERIC_SPELLS[id].targeting !== 'none',
  }))
}

/**
 * Subclass-locked tier-3 spells: `Radiance` (Priest, instant) and `Smite`
 * (Paladin, melee target). `ClericSpell.getSpellList` exposes them only to the
 * matching subclass, so the row is empty for a Cleric without one.
 */
export const CLERIC_TIER3_SPELL_IDS = ['radiance', 'smite'] as const

export type ClericTier3SpellId = (typeof CLERIC_TIER3_SPELL_IDS)[number]

export interface ClericTier3SpellView {
  readonly id: ClericTier3SpellId
  readonly name: string
  readonly needsTarget: boolean
}

export function clericTier3SpellViews(subclass: string | undefined): readonly ClericTier3SpellView[] {
  const id: ClericTier3SpellId | null = subclass === 'priest' ? 'radiance' : subclass === 'paladin' ? 'smite' : null
  if (id === null) return []
  return [{ id, name: CLERIC_SPELLS[id].displayName, needsTarget: CLERIC_SPELLS[id].targeting !== 'none' }]
}

export interface HolyTomeChargeView {
  readonly itemId: string | null
  readonly charge: number
  /** `HolyTome.chargeCap = min(level()+3, 10)`. */
  readonly chargeCap: number
  readonly available: boolean
}

type HolyTomeState = Pick<WorldState, 'items' | 'hero'>

/**
 * The Holy Tome the engine will cast from: the equipped artifact, or a carried
 * one when Light Reading is known. Read-only, matching `Engine.holyTome()`.
 */
export function holyTomeChargeView(state: HolyTomeState): HolyTomeChargeView {
  const equippedId = state.hero.equipment.artifact
  const equipped = equippedId ? state.items.find(item => item.id === equippedId) : undefined
  let tome: ItemState | undefined
  if (equipped?.typeId === 'item:holy-tome') {
    tome = equipped
  } else if ((state.hero.talents?.['light-reading'] ?? 0) > 0) {
    tome = state.items.find(item => item.typeId === 'item:holy-tome'
      && (item.location.kind === 'inventory' || item.location.kind === 'equipped')
      && item.location.ownerId === state.hero.id)
  }
  if (!tome) return { itemId: null, charge: 0, chargeCap: 0, available: false }

  const artifact = tome.components.find(component => component.typeId === 'content:artifact')
  const rawCharge = Number(artifact?.data.charge ?? 0)
  const charge = Number.isFinite(rawCharge) ? rawCharge : 0
  return {
    itemId: tome.id,
    charge,
    chargeCap: Math.min((tome.level ?? 0) + 3, 10),
    available: true,
  }
}

/**
 * `AscendBuff`-only tier-4 spells (`Judgement`, `DivineIntervention`, `Flash`).
 * `ClericSpell.getSpellList` appends them only while the hero has the matching
 * talent and an active Ascended Form, so this projection mirrors those gates.
 */
export const CLERIC_ASCENDED_SPELL_IDS = ['judgement', 'divine-intervention', 'flash'] as const

export type ClericAscendedSpellId = (typeof CLERIC_ASCENDED_SPELL_IDS)[number]

export interface ClericAscendedSpellView {
  readonly id: ClericAscendedSpellId
  readonly name: string
  readonly needsTarget: boolean
}

const CLERIC_ASCENDED_SPELL_NAMES: Readonly<Record<ClericAscendedSpellId, string>> = Object.freeze({
  judgement: '终末天启',
  'divine-intervention': '神圣干预',
  flash: '天堂阶梯',
})

type AscendedSpellHero = Pick<WorldState, 'hero'>['hero']

export function clericAscendedSpellViews(hero: AscendedSpellHero, now: number): readonly ClericAscendedSpellView[] {
  if ((hero.ascendedUntil ?? 0) <= now) return []
  const views: ClericAscendedSpellView[] = []
  for (const id of CLERIC_ASCENDED_SPELL_IDS) {
    if ((hero.talents?.[id] ?? 0) <= 0) continue
    if (id === 'divine-intervention' && hero.ascendInterventionCast === true) continue
    views.push({ id, name: CLERIC_ASCENDED_SPELL_NAMES[id], needsTarget: id === 'flash' })
  }
  return views
}
