/*
 * Presentation-only projection of the upstream artifact action list.
 *
 * Upstream `WndUseItem` lists `item.actions(hero)` and runs
 * `item.execute(hero, action)` for the chosen entry. The Web item panel had a
 * single generic action button, so the ported Horn of Plenty, Chalice of Blood,
 * Sandals of Nature and Dried Rose actions were unreachable from the GUI even
 * though the engine and headless adapter already support the commands.
 *
 * This module does not implement rules: it only exposes the exact `use`
 * command the engine already accepts (`{ type: 'use', itemId, action }`, plus
 * `cell` for ROOT) and mirrors the upstream action gates from
 * `HornOfPlenty.actions`, `ChaliceOfBlood.actions`, `SandalsOfNature.actions`
 * and `DriedRose.actions`. Damage, charge costs, charges to eat, seed
 * eligibility and ghost-outfit verdicts stay in `src/game`.
 */
import type { ItemState, SelectionRequest } from '../../game/contracts'
import { hasMessage, messageRawText, messageText } from './messages'
import { ITEM_IDS } from '../../game/content-ids'
import { HORN_LEVEL_CAP } from '../../game/artifact-horn'
import {
  CHALICE_LEVEL_CAP,
  CHALICE_MESSAGE_KEYS,
  isSandalsSeedKind,
  sandalsRootReady,
  type SandalsState,
} from '../../game/artifact-passives'
import { ROSE_CHARGE_CAP, roseCanOutfit } from '../../game/artifact-spellbook-rose'

/** `Item.execute(hero, action)` values wired by the Web `use` command. */
export type ArtifactUseAction = 'snack' | 'eat' | 'store' | 'prick' | 'feed' | 'root' | 'summon' | 'direct' | 'outfit'
/** `EquipableItem.actions` plus the four ported artifact action lists. */
export type ArtifactActionId = 'equip' | 'unequip' | ArtifactUseAction

/**
 * Read-only world facts the upstream `actions(hero)` list consults. The rose
 * hides every action until `Ghost.Quest.completed()`, and SUMMON additionally
 * needs a full charge.
 */
export interface ArtifactActionContext {
  readonly roseQuestCompleted: boolean
}

export interface ArtifactActionView {
  readonly id: ArtifactActionId
  readonly label: string
  /** Upstream `WndUseItem` highlights `defaultAction()` (horn SNACK, sandals ROOT). */
  readonly primary: boolean
  /** `null` for equip/unequip; otherwise the `use` action payload. */
  readonly useAction: ArtifactUseAction | null
  /** ROOT and DIRECT need a cell; every other action is immediate. */
  readonly needsTarget: boolean
}

/** The exact command shape the headless adapter sends. */
export type ArtifactIntent =
  | { readonly type: 'equip'; readonly itemId: string }
  | { readonly type: 'unequip'; readonly itemId: string }
  | { readonly type: 'use'; readonly itemId: string; readonly action: ArtifactUseAction; readonly cell?: number }

const ACTION_LABELS: Readonly<Record<ArtifactUseAction, string>> = {
  snack: '小吃一口',
  eat: '食用',
  store: '贮存',
  prick: '血祭',
  feed: '喂食',
  root: '扎根',
  summon: '召唤',
  direct: '指引',
  outfit: '配装',
}

/** Web artifact id -> upstream `items.artifacts.<class>` segment. */
const ARTIFACT_CLASS: Readonly<Record<string, string>> = Object.freeze({
  [ITEM_IDS.hornOfPlenty]: 'hornofplenty',
  [ITEM_IDS.chaliceOfBlood]: 'chaliceofblood',
  [ITEM_IDS.sandalsOfNature]: 'sandalsofnature',
  [ITEM_IDS.driedRose]: 'driedrose',
})

/** `Item.AC_*` label from the pinned bundle, with the established Web fallback. */
function actionLabel(typeId: string, id: ArtifactActionId): string {
  if (id === 'equip' || id === 'unequip') {
    const key = id === 'equip' ? 'items.equipableitem.ac_equip' : 'items.equipableitem.ac_unequip'
    return hasMessage(key) ? messageText(key) : (id === 'equip' ? '装备' : '卸下')
  }
  const artifact = ARTIFACT_CLASS[typeId]
  const key = artifact === undefined ? '' : `items.artifacts.${artifact}.ac_${id}`
  if (key && hasMessage(key)) return messageText(key)
  return ACTION_LABELS[id]
}

/** The four artifacts whose implemented action lists are ported. */
export function isArtifactActionType(typeId: string): boolean {
  return typeId === ITEM_IDS.hornOfPlenty || typeId === ITEM_IDS.chaliceOfBlood
    || typeId === ITEM_IDS.sandalsOfNature || typeId === ITEM_IDS.driedRose
}

function artifactData(item: ItemState): Record<string, unknown> {
  return item.components.find(component => component.typeId === 'content:artifact')?.data ?? {}
}

function isEquipped(item: ItemState): boolean {
  return item.location.kind === 'equipped' && item.location.slot === 'artifact'
}

function sandalsState(item: ItemState): SandalsState {
  const data = artifactData(item)
  return {
    level: Math.trunc(item.level),
    charge: Math.trunc(Number(data.charge ?? 0)),
    partialCharge: Number(data.partialCharge ?? 0),
    seeds: [],
    curSeedEffect: isSandalsSeedKind(data.curSeedEffect) ? data.curSeedEffect : null,
  }
}

/**
 * Upstream action list for the three ported artifacts, in `actions()` order:
 * `super.actions()` (equip/unequip) first, then the artifact's own actions.
 * Carried artifacts therefore always keep a way to equip them from the item
 * detail pane, which the old single-button UI could not offer for the horn.
 *
 * Gates mirror the pinned sources:
 *  - Horn: SNACK/EAT need equipment and charge > 0; STORE needs equipment,
 *    `level() < levelCap` and `!cursed`.
 *  - Chalice: PRICK needs equipment, `level() < levelCap` and `!cursed`.
 *  - Sandals: FEED needs equipment and `!cursed`; ROOT additionally needs a
 *    current seed effect and enough charge (`sandalsRootReady`).
 *  - Rose: no actions until the Sad Ghost quest is complete. SUMMON then needs
 *    a full charge (`ROSE_CHARGE_CAP`), an uncursed rose and no stored ghost;
 *    DIRECT appears once a ghost id is stored; OUTFIT needs an identified,
 *    uncursed rose (`roseCanOutfit`). The engine still owns level validation.
 * `MagicImmune`, class invulnerability and the unported `RESIN` state are not
 * in this port, matching the engine's own gates in `src/game/engine.ts`.
 */
export function artifactActionViews(
  item: ItemState,
  context: ArtifactActionContext = { roseQuestCompleted: false },
): ArtifactActionView[] {
  if (!isArtifactActionType(item.typeId)) return []
  const equipped = isEquipped(item)
  const views: ArtifactActionView[] = [{
    id: equipped ? 'unequip' : 'equip',
    label: actionLabel(item.typeId, equipped ? 'unequip' : 'equip'),
    primary: false,
    useAction: null,
    needsTarget: false,
  }]
  if (!equipped) return views

  const data = artifactData(item)
  const charge = Math.trunc(Number(data.charge ?? 0))
  const action = (id: ArtifactUseAction, primary = false, needsTarget = false): ArtifactActionView => ({
    id, label: actionLabel(item.typeId, id), primary, useAction: id, needsTarget,
  })

  if (item.typeId === ITEM_IDS.hornOfPlenty) {
    if (charge > 0) {
      views.push(action('snack', true))
      views.push(action('eat'))
    }
    if (item.level < HORN_LEVEL_CAP && !item.cursed) views.push(action('store'))
    return views
  }

  if (item.typeId === ITEM_IDS.chaliceOfBlood) {
    if (item.level < CHALICE_LEVEL_CAP && !item.cursed) views.push(action('prick'))
    return views
  }

  if (item.typeId === ITEM_IDS.sandalsOfNature) {
    if (item.cursed) return views
    views.push(action('feed'))
    if (sandalsRootReady(sandalsState(item))) views.push(action('root', true, true))
    return views
  }

  if (item.typeId === ITEM_IDS.driedRose) {
    if (!context.roseQuestCompleted) return views
    const hasGhost = Math.trunc(Number(data.ghostId ?? 0)) !== 0
    if (!hasGhost && charge === ROSE_CHARGE_CAP && !item.cursed) views.push(action('summon', true))
    if (hasGhost) views.push(action('direct', true, true))
    if (roseCanOutfit({ identified: item.identified, cursed: item.cursed, vaultLevel: false })) {
      views.push(action('outfit'))
    }
    return views
  }

  return views
}

/**
 * Builds the command for one action. `cell` is only used by ROOT, exactly like
 * the headless `{ type: 'use', itemId, action: 'root', cell }` command.
 */
export function artifactActionCommand(view: ArtifactActionView, itemId: string, cell?: number): ArtifactIntent {
  if (view.id === 'equip' || view.id === 'unequip') return { type: view.id, itemId }
  return {
    type: 'use',
    itemId,
    action: view.useAction ?? (view.id as ArtifactUseAction),
    ...(cell === undefined ? {} : { cell }),
  }
}

/** Source item type behind a pending item selection (horn store / sandals feed). */
function selectionSourceType(stateItems: readonly ItemState[], request: SelectionRequest): string | undefined {
  if (request.kind !== 'item') return undefined
  return stateItems.find(item => item.id === request.sourceItemId)?.typeId
}

/**
 * Upstream `WndBag` prompt for the two ported artifact item selectors. Returns
 * `null` for every other request so the existing generic copy stays.
 */
export function artifactSelectionPrompt(
  request: SelectionRequest,
  stateItems: readonly ItemState[],
): string | null {
  if (request.kind !== 'item') return null
  const typeId = selectionSourceType(stateItems, request)
  if (typeId === ITEM_IDS.hornOfPlenty) {
    return hasMessage('items.artifacts.hornofplenty.prompt')
      ? messageRawText('items.artifacts.hornofplenty.prompt')
      : '选择要贮存的食物。只有可贮存的食品会消耗行动；取消不会消耗行动。'
  }
  if (typeId === ITEM_IDS.sandalsOfNature) {
    return hasMessage('items.artifacts.sandalsofnature.prompt')
      ? messageRawText('items.artifacts.sandalsofnature.prompt')
      : '选择一颗种子喂给自然凉鞋。凉鞋无法吸收的种子不可选；取消不会消耗行动。'
  }
  if (typeId === ITEM_IDS.driedRose) {
    return hasMessage('items.artifacts.driedrose$wndghosthero.desc')
      ? messageRawText('items.artifacts.driedrose$wndghosthero.desc')
      : '选择要交给幽灵的武器或护甲。幽灵只能使用你已确定无诅咒的普通装备。'
  }
  return null
}

/** Window title for the ported artifact requests. */
export function artifactRequestTitle(
  request: SelectionRequest,
  stateItems: readonly ItemState[],
): string | null {
  if (request.kind === 'confirmation' && request.messageKey.startsWith(`${CHALICE_MESSAGE_KEYS.prickWarn}:`)) {
    return '血之圣杯'
  }
  if (request.kind !== 'item') return null
  const typeId = selectionSourceType(stateItems, request)
  if (typeId === ITEM_IDS.hornOfPlenty) return '贮存食物'
  if (typeId === ITEM_IDS.sandalsOfNature) return '喂食种子'
  if (typeId === ITEM_IDS.driedRose) {
    return hasMessage('items.artifacts.driedrose$wndghosthero.title')
      ? messageText('items.artifacts.driedrose$wndghosthero.title')
      : '幽灵的装备'
  }
  return null
}

/**
 * `ChaliceOfBlood.execute(AC_PRICK)` warning. The engine already formatted the
 * damage range and death chance into the request's message key
 * (`prick_warn:min:max:percent`); this only renders the numbers it received.
 */
export function chalicePrickPrompt(messageKey: string): string | null {
  const [key, min, max, percent] = messageKey.split(':')
  if (key !== CHALICE_MESSAGE_KEYS.prickWarn) return null
  // `prick_warn` is a zh bundle entry with `%1$d`, `%2$d`, `%3$s%%`.
  if (hasMessage(key)) {
    const rendered = messageText(key, [Number(min), Number(max), percent ?? ''])
    if (rendered !== key) return rendered
  }
  return `每献祭一次，圣杯都会吸走更多生命力，同时加快你的自然生命恢复。\n\n`
    + `这次献祭会对自身造成 ${min}~${max} 点伤害，可被物理/魔法防御与减伤降低。`
    + `若不计算减伤，有 ${percent}% 的概率耗尽你的生命。\n\n确定要为圣杯献上更多生命吗？`
}

/** Request copy shared by the modal and the item panel. */
export function artifactRequestPrompt(
  request: SelectionRequest,
  stateItems: readonly ItemState[],
): string | null {
  if (request.kind === 'confirmation') return chalicePrickPrompt(request.messageKey)
  return artifactSelectionPrompt(request, stateItems)
}
