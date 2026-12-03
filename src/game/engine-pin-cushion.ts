/**
 * `PinCushion` runtime wiring: the shared `detach` drop and
 * `VaultBossElemental.PinCushionRemover`.
 *
 * Derived from the pinned upstream commit:
 *   actors/buffs/PinCushion.java                     grabOne/detach
 *   actors/mobs/quest/vault/VaultBossElemental.java  add(PinCushion),
 *                                                    setElementalForm,
 *                                                    PinCushionRemover.act
 *   actors/mobs/CrystalGuardian.java                 recovery detach + throwItems
 *   actors/buffs/AllyBuff.java                       attachTo detach
 *
 * The list arithmetic and the remover candidate/plan rules live in
 * pin-cushion.ts; this module only turns a plan into real heap items and owns
 * the boss-turn hook. `PinCushion` is a Buff upstream, but the Web port keeps
 * the stuck stacks on `MobState.pinCushion` (save-validated, see
 * validation.ts), so every `detach` site has to call one of these helpers.
 */
import type { Engine } from './engine'
import type { Mutable, MobState, PinCushionItemSnapshot } from './contracts'
import { vaultBossRemoverCandidates, vaultBossRemoverDropPlan } from './pin-cushion'

/**
 * Spawn one stuck stack as a real heap item. `MissileWeapon.durability` keeps
 * the tip leftover, so the dropped dart is identical to the stuck one (same
 * contract as the death drop in engine-loot.ts).
 */
export function spawnPinCushionStack(engine: Engine, entry: PinCushionItemSnapshot, cell: number): void {
  engine.spawnItem(entry.typeId, cell, entry.quantity, item => {
    item.level = entry.level
    const missile = item.components.find(component => component.typeId === 'content:missile')
    if (missile) (missile.data as Record<string, unknown>).durability = entry.durability
  })
}

/**
 * `PinCushion.detach`: drop every remaining stack at `cell` (the target's own
 * cell upstream) and clear the list. Used by `CrystalGuardian.isAlive`'s buff
 * strip, its recovery tick and `AllyBuff.attachTo`.
 */
export function detachPinCushionAtCell(this: Engine, mob: Mutable<MobState>, cell: number, action: string): boolean {
  const cushion = mob.pinCushion
  if (!cushion || cushion.items.length === 0) return false
  for (const entry of cushion.items) spawnPinCushionStack(this, entry, cell)
  // `delete` instead of `= undefined`: the save envelope is a structured clone,
  // and a present-but-undefined key is rejected by the JSON save validator.
  delete mob.pinCushion
  this.emit('item', mob, null, {
    action,
    cell,
    stacks: cushion.items.length,
    count: cushion.items.reduce((sum, entry) => sum + entry.quantity, 0),
  }, mob.pos, cell)
  return true
}

/**
 * `VaultBossElemental.PinCushionRemover.act`.
 *
 * Upstream attaches the remover through `Buff.affect` in two places:
 * `add(PinCushion)` (only outside frost form, `preferGrouping` = current fire
 * form) and `setElementalForm` (always, `preferGrouping` = the form being left,
 * because `this.form` is still the old one). At `VFX_PRIO` it then drops every
 * stuck stack with `Random.element(candidates)` and detaches.
 *
 * The Web port has no buff actor for it, so the boss-turn hook runs it before
 * the boss's own action (see engine-vault.ts), and a form change runs it
 * immediately. `preferGrouping` is supplied by the caller because it depends on
 * which upstream site scheduled the removal, not on the current form.
 */
export function vaultBossPinCushionRemoverImpl(this: Engine, boss: Mutable<MobState>, preferGrouping: boolean): boolean {
  const cushion = boss.pinCushion
  if (!cushion || cushion.items.length === 0) return false
  const map = this.map()
  const candidates = vaultBossRemoverCandidates(boss.pos, this.w.hero.pos, {
    width: map.width,
    height: map.height,
    passable: map.passable,
    heapCells: map.heaps.map(heap => heap.cell),
  }, preferGrouping)
  const drops = vaultBossRemoverDropPlan(cushion, candidates, this.random)
  let count = 0
  for (const drop of drops) {
    // `Random.element` of an empty list returns null upstream and would throw
    // on unboxing; the port keeps the stack at the boss cell instead of losing
    // it or aborting the turn.
    spawnPinCushionStack(this, drop.stack, drop.cell ?? boss.pos)
    count += drop.stack.quantity
  }
  delete boss.pinCushion
  this.emit('item', boss, null, {
    action: 'vault-boss-pin-cushion-drop',
    form: boss.vaultBossForm ?? 'fire',
    preferGrouping,
    stacks: drops.length,
    count,
    cells: drops.map(drop => drop.cell ?? boss.pos),
  }, boss.pos, boss.pos)
  return true
}
