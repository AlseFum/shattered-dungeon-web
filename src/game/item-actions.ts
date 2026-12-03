/**
 * `Item.actions(Hero)` offers the base `AC_DROP`/`AC_THROW` actions unless a
 * subclass overrides it. `CorpseDust.actions` returns an empty list ("yup, no
 * dropping this one"), which removes both actions from `WndBag` and makes
 * `Hero.drop`/`Hero.throwItem` unreachable for it.
 *
 * `ItemDefinition.suppressBaseActions` models that override. Engine commands
 * reject the action (so a stale client cannot bypass the UI) and the inventory
 * panel uses the same predicate to hide the drop button. Dynamic overrides
 * (`Amulet.actions` is empty only while AscensionChallenge is active) stay
 * engine-side rules because they depend on world state.
 */
import type { ItemDefinition } from './content'

export function itemAllowsBaseActions(definition: Pick<ItemDefinition, 'suppressBaseActions'> | undefined): boolean {
  return definition?.suppressBaseActions !== true
}