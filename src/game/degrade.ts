/**
 * `Degrade`: while the debuff is active, every carried or equipped item reads a
 * reduced level through `Item.buffedLvl()`. Strength requirements, max charges
 * and item descriptions keep the raw `level()`; only gameplay formulas that ask
 * for the buffed level use these helpers.
 */
import type { ItemState, WorldState } from './contracts'

/** `Degrade.DURATION`: 30 turns. */
export const DEGRADE_DURATION = 30

/** `Degrade.reduceLevel`: 1/2/3/4/5/6/7/8/9/10 -> 1/2/3/3/4/4/4/5/5/5. */
export function degradeReduceLevel(level: number): number {
  return level <= 0 ? level : Math.round(Math.sqrt(2 * (level - 1)) + 1)
}

/** `Dungeon.hero.belongings.contains(item)` for the inventory/equipment slots. */
export function itemIsCarriedOrEquipped(world: WorldState, item: ItemState): boolean {
  if (world.hero.equipment.weapon === item.id || world.hero.equipment.armor === item.id
    || world.hero.equipment.ring === item.id || world.hero.equipment.misc === item.id) return true
  return item.location.kind === 'inventory' || item.location.kind === 'equipped'
}

/** `Dungeon.hero.buff(Degrade.class) != null`. */
export function heroHasDegrade(world: WorldState): boolean {
  return world.actors.some(actor => actor.active && actor.typeId === 'buff:degrade'
    && actor.components[0]?.data.targetId === world.hero.id)
}

/** `Item.buffedLvl()` for a formula that works from an explicit base level. */
export function itemBuffedLevel(world: WorldState, item: ItemState, baseLevel: number): number {
  return heroHasDegrade(world) && itemIsCarriedOrEquipped(world, item)
    ? degradeReduceLevel(baseLevel)
    : baseLevel
}
