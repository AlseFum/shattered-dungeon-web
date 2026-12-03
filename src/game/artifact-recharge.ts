/**
 * `ArtifactRecharge.chargeArtifacts(hero, turns)` for the ported artifacts.
 *
 * Pinned source: items/artifacts/Artifact.java `ArtifactBuff.charge` plus each
 * artifact's `charge(Hero, float)` override. Only the equipped artifact has an
 * ArtifactBuff upstream, so this applies to one item. CapeOfThorns needs the
 * Thorns proc and is reported as unsupported instead of silently skipping it.
 */
import { armbandArtifactRecharge } from './artifact-armband'

export interface ArtifactRechargeInput {
  readonly typeId: string
  readonly level: number
  readonly cursed: boolean
  readonly magicImmune: boolean
  readonly equipped: boolean
  readonly charge: number
  readonly partialCharge: number
  /** `ArtifactRecharge.chargeArtifacts(hero, turns)` argument. */
  readonly amount: number
  /** `Talent.LIGHT_READING` points for HolyTome's unequipped branch. */
  readonly lightReadingPoints: number
  /** DriedRose: true when the rose ghost exists and is below max HP. */
  readonly ghostMissingHp: boolean
  readonly ghostHt: number
  /** CapeOfThorns.cooldown (only zero charges). */
  readonly cooldown: number
}

export type ArtifactRechargeResult =
  | { readonly ok: true; readonly charge: number; readonly partialCharge: number; readonly ghostHeal: number; readonly cooldown?: number; readonly radiating?: boolean }
  | { readonly ok: false; readonly reason: string }

const ITEM_IDS = {
  hornOfPlenty: 'item:horn-of-plenty',
  unstableSpellbook: 'item:unstable-spellbook',
  alchemistsToolkit: 'item:alchemists-toolkit',
  etherealChains: 'item:ethereal-chains',
  talismanOfForesight: 'item:talisman-of-foresight',
  sandalsOfNature: 'item:sandals-of-nature',
  timekeepersHourglass: 'item:timekeepers-hourglass',
  lloydsBeacon: 'item:lloyds-beacon',
  holyTome: 'item:holy-tome',
  driedRose: 'item:dried-rose',
  capeOfThorns: 'item:cape-of-thorns',
  masterThievesArmband: 'item:master-thieves-armband',
} as const

function roll(charge: number, partial: number, cap: number | null, clampPartialAtCap: boolean): { charge: number; partialCharge: number } {
  while (partial >= 1 && (cap === null || charge < cap)) { partial--; charge++ }
  if (cap !== null && charge >= cap) {
    charge = cap
    if (clampPartialAtCap) partial = 0
  }
  return { charge, partialCharge: partial }
}

export function applyArtifactRecharge(input: ArtifactRechargeInput): ArtifactRechargeResult {
  const { typeId, level, cursed, magicImmune, equipped, amount } = input
  let { charge, partialCharge } = input
  switch (typeId) {
    case ITEM_IDS.capeOfThorns: {
      // `CapeOfThorns.charge`: add only while off cooldown; full charge calls
      // `Thorns.proc(0, null, null)`, which starts the radiating cooldown.
      if (input.cooldown === 0) charge += Math.round(4 * amount)
      const cap = 100
      if (charge >= cap) return { ok: true, charge: 0, partialCharge: 0, ghostHeal: 0, cooldown: 10 + level, radiating: true }
      return { ok: true, charge, partialCharge, ghostHeal: 0 }
    }
    case ITEM_IDS.driedRose: {
      if (cursed || magicImmune) return { ok: true, charge, partialCharge, ghostHeal: 0 }
      if (input.ghostMissingHp) return { ok: true, charge, partialCharge, ghostHeal: Math.round((1 + level / 3) * amount) }
      if (charge < 100) partialCharge += 4 * amount
      const rolled = roll(charge, partialCharge, 100, true)
      return { ok: true, ...rolled, ghostHeal: 0 }
    }
    case ITEM_IDS.etherealChains: {
      if (cursed || magicImmune) return { ok: true, charge, partialCharge, ghostHeal: 0 }
      const target = 5 + level * 2
      if (charge < target * 2) partialCharge += 0.5 * amount
      return { ok: true, ...roll(charge, partialCharge, null, false), ghostHeal: 0 }
    }
    case ITEM_IDS.hornOfPlenty: {
      const cap = 5 + Math.trunc(level / 2)
      if (charge < cap && !cursed && !magicImmune) partialCharge += 0.25 * amount
      return { ok: true, ...roll(charge, partialCharge, cap, true), ghostHeal: 0 }
    }
    case ITEM_IDS.sandalsOfNature: {
      if (cursed || magicImmune) return { ok: true, charge, partialCharge, ghostHeal: 0 }
      if (charge < 100) partialCharge += 2 * amount
      return { ok: true, ...roll(charge, partialCharge, 100, true), ghostHeal: 0 }
    }
    case ITEM_IDS.timekeepersHourglass: {
      const cap = 5 + level
      if (charge < cap && !cursed && !magicImmune) partialCharge += 0.25 * amount
      return { ok: true, ...roll(charge, partialCharge, cap, true), ghostHeal: 0 }
    }
    case ITEM_IDS.talismanOfForesight: {
      if (cursed || magicImmune) return { ok: true, charge, partialCharge, ghostHeal: 0 }
      if (charge < 100) partialCharge += 2 * amount
      return { ok: true, ...roll(charge, partialCharge, 100, true), ghostHeal: 0 }
    }
    case ITEM_IDS.unstableSpellbook: {
      const cap = Math.trunc(level * 0.6) + 2
      if (charge < cap && !cursed && !magicImmune) partialCharge += 0.1 * amount
      return { ok: true, ...roll(charge, partialCharge, cap, true), ghostHeal: 0 }
    }
    case ITEM_IDS.alchemistsToolkit: {
      if (magicImmune) return { ok: true, charge, partialCharge, ghostHeal: 0 }
      partialCharge += 0.25 * amount
      return { ok: true, ...roll(charge, partialCharge, null, false), ghostHeal: 0 }
    }
    case ITEM_IDS.holyTome: {
      if (cursed || magicImmune) return { ok: true, charge, partialCharge, ghostHeal: 0 }
      const cap = Math.min(level + 3, 10)
      if (charge < cap) {
        const scaled = equipped ? amount : amount * ((0.75 * input.lightReadingPoints) / 3)
        partialCharge += 0.25 * scaled
      }
      return { ok: true, ...roll(charge, partialCharge, cap, true), ghostHeal: 0 }
    }
    case ITEM_IDS.lloydsBeacon: {
      const cap = 3 + level
      if (charge < cap) partialCharge += 0.25 * amount
      return { ok: true, ...roll(charge, partialCharge, cap, true), ghostHeal: 0 }
    }
    case ITEM_IDS.masterThievesArmband: {
      const result = armbandArtifactRecharge({ level, charge, partialCharge, amount, cursed, magicImmune })
      return { ok: true, charge: result.charge, partialCharge: result.partialCharge, ghostHeal: 0 }
    }
    default:
      // ChaliceOfBlood/SkeletonKey/CloakOfShadows do not override
      // Artifact.charge, so ArtifactRecharge does nothing for them.
      return { ok: true, charge, partialCharge, ghostHeal: 0 }
  }
}
