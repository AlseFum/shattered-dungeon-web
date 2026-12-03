/**
 * `Weapon.proc` / `Armor.defenseProc` use-based identification:
 *   uses = min(availableUsesToID, Talent.itemIDSpeedFactor(hero, item))
 *   availableUsesToID -= uses; usesLeftToID -= uses
 *   at <= 0 the item is identified (levelKnown/cursedKnown/identified).
 *
 * The component floats are persisted in `content:weapon` / `content:armor`.
 */
import type { Engine } from './engine'
import type { Mutable, ItemState } from './contracts'
import { pointsInTalent, type TalentPoints } from './talents'

export type IdentificationItemKind = 'melee' | 'missile' | 'armor' | 'wand' | 'ring'

/** `Talent.itemIDSpeedFactor` for the class-specific intuition talents. */
export function itemIdSpeedFactor(talents: TalentPoints | undefined, kind: IdentificationItemKind): number {
  const points = (id: string) => pointsInTalent(talents, id as never)
  let factor = 1
  if (kind === 'melee') {
    factor *= 1 + 1.5 * points('adventurers-intuition')
    factor *= 1 + 0.75 * points('veterans-intuition')
  } else if (kind === 'armor') {
    factor *= 1 + 0.75 * points('adventurers-intuition')
    factor *= 1 + points('veterans-intuition')
  } else if (kind === 'wand') {
    factor *= 1 + 2 * points('scholars-intuition')
  } else if (kind === 'missile') {
    factor *= 1 + 2 * points('survivalists-intuition')
  } else if (kind === 'ring') {
    factor *= 1 + points('thiefs-intuition')
  }
  return factor
}

/** Progress one use; returns true when this use identified the item. */
export function progressItemIdentification(
  engine: Pick<Engine, 'emit'>,
  item: Mutable<ItemState>,
  kind: IdentificationItemKind,
  talents: TalentPoints | undefined,
): boolean {
  if (item.levelKnown) return false
  const component = item.components.find(entry => entry.typeId === (kind === 'armor' ? 'content:armor' : kind === 'missile' ? 'content:missile' : 'content:weapon'))
  if (!component) return false
  const available = Number(component.data.availableUsesToID ?? 0)
  if (!(available > 0)) return false
  const uses = Math.min(available, itemIdSpeedFactor(talents, kind))
  component.data.availableUsesToID = available - uses
  const left = Number(component.data.usesLeftToID ?? 0) - uses
  component.data.usesLeftToID = left
  if (left > 0) return false
  item.identified = true
  item.levelKnown = true
  item.cursedKnown = true
  engine.emit('item', null, null, { action: 'identify-by-use', itemId: item.id, typeId: item.typeId, kind }, item.location.kind === 'heap' ? item.location.cell : 0, 0)
  return true
}

/**
 * `Hero.earnExp`: call every belonging's `onHeroGainExp(percent)`. The port
 * wires the Weapon/Armor/Missile subset that has persisted use meters.
 * `levelPercent = exp / maxExp` before the level-up loop.
 */
export function gainItemIdentificationOnExpImpl(this: Engine, levelPercent: number): void {
  if (!(levelPercent > 0)) return
  const hero = this.w.hero
  const definitions = this.dep.definitions
  const progress = (item: Mutable<ItemState>, kind: IdentificationItemKind, maxUses: number): void => {
    if (item.levelKnown) return
    const component = item.components.find(entry => entry.typeId === (kind === 'armor' ? 'content:armor' : kind === 'missile' ? 'content:missile' : 'content:weapon'))
    if (!component) return
    const half = maxUses / 2
    const available = Number(component.data.availableUsesToID ?? 0)
    if (available > half) return
    const factor = itemIdSpeedFactor(hero.talents, kind)
    component.data.availableUsesToID = Math.min(half, available + levelPercent * factor * maxUses)
  }
  const weaponId = hero.equipment.weapon
  const weapon = weaponId ? this.w.items.find(item => item.id === weaponId) : undefined
  const weaponDefinition = weapon ? definitions.get(weapon.typeId) as { weapon?: { usesToID?: number } } | undefined : undefined
  if (weapon) progress(weapon, 'melee', weaponDefinition?.weapon?.usesToID ?? 20)
  const armorId = hero.equipment.armor
  const armor = armorId ? this.w.items.find(item => item.id === armorId) : undefined
  const armorDefinition = armor ? definitions.get(armor.typeId) as { armor?: { usesToID?: number } } | undefined : undefined
  if (armor) progress(armor, 'armor', armorDefinition?.armor?.usesToID ?? 10)
  for (const item of this.w.items) {
    if (item.location.kind !== 'inventory' || item.location.ownerId !== hero.id) continue
    if (!item.components.some(entry => entry.typeId === 'content:missile')) continue
    const definition = definitions.get(item.typeId) as { weapon?: { usesToID?: number } } | undefined
    progress(item, 'missile', definition?.weapon?.usesToID ?? 20)
  }
  // `Ring.onHeroGainExp`: one level of use identifies the ring; levelsToID is
  // decremented by levelPercent * itemIDSpeedFactor.
  const ringId = hero.equipment.ring
  const ring = ringId ? this.w.items.find(item => item.id === ringId) : undefined
  if (ring && !ring.levelKnown) {
    const component = ring.components.find(entry => entry.typeId === 'content:ring')
    if (component) {
      const left = Number(component.data.levelsToID ?? 1) - levelPercent * itemIdSpeedFactor(hero.talents, 'ring')
      component.data.levelsToID = left
      if (left <= 0) {
        ring.identified = true
        ring.levelKnown = true
        ring.cursedKnown = true
        // `Ring.setKnown`: identifying one ring class marks its gem/type known for
        // every ring of the same class.
        this.markTypeKnown(ring.typeId)
        this.emit('item', null, null, { action: 'identify-by-use', itemId: ring.id, typeId: ring.typeId, kind: 'ring' }, 0, 0)
      }
    }
  }
}
