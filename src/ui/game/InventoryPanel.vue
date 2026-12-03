<script setup lang="ts">
import { computed } from 'vue'
import type { EquipmentSlot, ItemState, WorldState } from '../../game/contracts'
import { CONTENT_DEFINITIONS, ITEM_DEFINITIONS_BY_ID, type ItemDefinition } from '../../game/content'
import { itemAllowsBaseActions } from '../../game/item-actions'
import { contentDescriptionHtml } from './content-descriptions'
import type { ArtifactActionView } from './artifact-actions'
import { useItemAppearances } from './item-appearance-context'
import { itemStatLines } from './item-stats'
import { actionName, itemAffixDescriptionKey, itemPresentation } from './presentation'
import { hasMessage, messageText } from './messages'
import { QUICKSLOT_SIZE } from '../../game/quickslot'
import ItemIcon from './ItemIcon.vue'
import { t } from './i18n'

export interface EquipmentSlotView {
  slot: EquipmentSlot
  label: string
  item?: ItemState
}

const props = defineProps<{
  state: WorldState
  equipment: readonly EquipmentSlotView[]
  bagName: string
  items: readonly ItemState[]
  emptySlots: number
  selected: ItemState | null
  selectedBagContentsCount: number
  artifactActions: readonly ArtifactActionView[]
  quickslots: readonly (ItemState | null)[]
  selectedQuickslot: number
  canAct: boolean
  canSealTransfer: boolean
  canImbue: boolean
  canEquipSecondary: boolean
  secondaryAction: 'throw' | null
  canAssignQuickslot: boolean
}>()
const emit = defineEmits<{
  select: [item: ItemState]
  clear: []
  openBag: [item: ItemState]
  artifactAction: [view: ArtifactActionView]
  use: []
  sealTransfer: []
  imbue: []
  equipSecondary: []
  secondaryAction: []
  assignSlot: [slot: number]
  assignNext: []
  clearQuickslot: []
  command: [intent: { type: 'seal-detach' } | { type: 'class-armor-transfer' } | { type: 'seal-affix' } | { type: 'seal-transfer' }]
  addNote: []
  drop: []
}>()

const appearances = useItemAppearances()
const definitionOf = (item: ItemState) => CONTENT_DEFINITIONS.get(item.typeId) as ItemDefinition | undefined
const wandMax = (item: ItemState) => { const wand = definitionOf(item)?.wand; return wand ? Math.min(wand.initialCharges + Math.max(0, item.level), 10) : null }
const artifactChargeCap = (item: ItemState) => definitionOf(item)?.artifact?.chargeCap ?? null
const artifactCharge = (item: ItemState) => { const part = item.components.find(component => component.typeId === 'content:artifact'); return part ? Number(part.data.charge) || 0 : 0 }
const bagOf = (item: ItemState) => definitionOf(item)?.bag
const hasBaseActions = (item: ItemState) => itemAllowsBaseActions(ITEM_DEFINITIONS_BY_ID.get(item.typeId))
const displayItem = (item: ItemState) => itemPresentation(item, appearances.value?.[item.typeId] ?? null)
const customDescription = computed(() => {
  const item = props.selected
  if (!item) return null
  const key = itemAffixDescriptionKey(item)
  return key && hasMessage(key) ? messageText(key) : null
})
</script>

<template>
  <section data-testid="inventory-panel" class="inventory-panel">
    <div class="inventory-layout" :class="{ 'has-detail': !!selected }">
      <div class="inventory-main">
        <div class="equipment-strip" data-testid="equipment-slots" :aria-label="t('hud.equipmentSlots')">
          <button
            v-for="slot in equipment"
            :key="slot.slot"
            class="equipment-slot"
            data-ui-click="slot"
            :class="{ empty: !slot.item }"
            :data-slot="slot.slot"
            data-testid="equipment-slot"
            :disabled="!slot.item"
            :title="slot.item ? t('hud.equipSlot', { slot: slot.label, item: displayItem(slot.item).name }) : t('hud.slotEmpty', { slot: slot.label })"
            :aria-label="slot.item ? t('hud.equipSlot', { slot: slot.label, item: displayItem(slot.item).name }) : t('hud.slotEmpty', { slot: slot.label })"
            @click="slot.item && emit('select', slot.item)"
          >
            <ItemIcon v-if="slot.item" :item="slot.item" :scale="2" />
          </button>
        </div>
        <div class="inv-section">
          <div class="inventory-section-head"><h3 data-testid="inventory-section-title">{{ bagName }}</h3></div>
          <div class="inventory-grid">
            <button
              v-for="item in items"
              :key="item.id"
              :class="{ selected: selected?.id === item.id, secondary: item.location.kind === 'equipped' && item.location.slot === 'second-weapon' }"
              :title="displayItem(item).name"
              :aria-label="displayItem(item).name"
              data-ui-click="slot"
              data-testid="inventory-slot"
              :data-item-id="item.id"
              @click="emit('select', item)"
            >
              <div class="item-icon-wrap">
                <ItemIcon :item="item" :scale="2" />
                <span v-if="item.quantity > 1" class="item-count">{{ item.quantity }}</span>
                <span v-if="item.location.kind === 'equipped' && item.location.slot === 'second-weapon'" class="item-secondary-mark">{{ t('item.offhand') }}</span>
                <span v-if="artifactChargeCap(item) !== null" class="item-charge"><span class="visually-hidden">{{ t('settings.charge') }} </span>{{ t('hud.chargeValue', { current: artifactCharge(item), max: artifactChargeCap(item)! }) }}</span>
                <span v-else-if="wandMax(item) !== null" class="item-charge"><span class="visually-hidden">{{ t('settings.charge') }} </span>{{ t('hud.chargeValue', { current: item.charges ?? 0, max: wandMax(item) ?? 0 }) }}</span>
              </div>
            </button>
            <div v-for="slot in emptySlots" :key="`empty-${slot}`" class="inventory-empty-slot" data-testid="inventory-empty-slot" aria-hidden="true"></div>
          </div>
        </div>
      </div>
      <aside v-if="selected" data-testid="item-detail" class="inventory-detail-pane">
        <button class="text-back" @click="emit('clear')">{{ t('item.backToBag') }}</button>
        <div class="item-hero">
          <ItemIcon :item="selected" :scale="5" />
          <div class="item-heading">
            <h3>{{ displayItem(selected).name }}</h3>
            <div class="item-meta">
              <span class="chip">{{ itemPresentation(selected).category }}</span>
              <span class="chip">{{ t('item.quantityValue', { value: selected.quantity }) }}</span>
              <span v-if="selected.levelKnown && selected.level > 0" class="chip gold-chip">+{{ selected.level }}</span>
              <span v-if="selected.location.kind === 'equipped'" class="chip gold-chip">{{ t('item.equipped') }}</span>
              <span v-if="wandMax(selected) !== null" class="chip">{{ t('item.chargeRatio', { current: selected.charges ?? 0, max: wandMax(selected) ?? 0 }) }}</span>
              <span v-if="artifactChargeCap(selected) !== null" class="chip">{{ t('item.chargeRatio', { current: artifactCharge(selected), max: artifactChargeCap(selected)! }) }}</span>
            </div>
          </div>
        </div>
        <p v-if="selected.cursedKnown" :class="selected.cursed ? 'warning' : 'muted'">{{ selected.cursed ? t('item.cursed') : t('item.noCurse') }}</p>
        <p class="item-description" data-testid="item-description" v-html="contentDescriptionHtml(selected.typeId, selected)"></p>
        <p v-if="customDescription" class="item-description" data-testid="item-affix-description" v-html="customDescription"></p>
        <dl v-if="itemStatLines(selected).length" class="item-stats" data-testid="item-stats">
          <div v-for="line in itemStatLines(selected)" :key="line.label"><dt>{{ line.label }}</dt><dd>{{ line.value }}</dd></div>
        </dl>
        <button v-if="bagOf(selected)" data-testid="item-open-container" :disabled="!canAct || selectedBagContentsCount === 0" class="primary item-action" @click="emit('openBag', selected)">{{ t('item.openContainer', { count: selectedBagContentsCount }) }}</button>
        <template v-if="artifactActions.length">
          <button v-for="view in artifactActions" :key="view.id" data-testid="artifact-action" :data-action="view.id" :disabled="!canAct" class="item-action" :class="{ primary: view.primary }" @click="emit('artifactAction', view)">{{ view.label }}<template v-if="view.needsTarget">{{ t('item.needsTarget') }}</template></button>
        </template>
        <button v-else-if="itemPresentation(selected).action" data-testid="item-action" :data-action="itemPresentation(selected).action" :disabled="!canAct" class="primary item-action" @click="emit('use')">{{ actionName[itemPresentation(selected).action!] }}</button>
        <button v-if="canSealTransfer" data-testid="seal-transfer" :disabled="!canAct" class="item-action" @click="emit('sealTransfer')">{{ t('item.transferSeal') }}</button>
        <button v-if="canImbue" data-testid="imbue-wand" :disabled="!canAct" class="item-action" @click="emit('imbue')">{{ t('item.imbueWand') }}</button>
        <button v-if="canEquipSecondary" data-testid="item-equip-secondary" :disabled="!canAct" class="item-action" @click="emit('equipSecondary')">{{ t('item.equipSecondary') }}</button>
        <button v-if="secondaryAction" data-testid="item-secondary-action" :data-action="secondaryAction" :disabled="!canAct" class="item-action" @click="emit('secondaryAction')">{{ actionName[secondaryAction] }}</button>
        <p v-else-if="bagOf(selected)" class="muted">{{ t('item.containerEmpty') }}</p>
        <p v-else class="muted">{{ t('item.unsupported') }}</p>
        <div v-if="canAssignQuickslot" class="quickslot-assign" data-testid="quickslot-assign">
          <span class="quickslot-assign-label">{{ t('item.quickslotLabel') }}</span>
          <button
            v-for="slot in QUICKSLOT_SIZE"
            :key="slot"
            type="button"
            class="quickslot-assign-slot"
            :class="{ assigned: quickslots[slot - 1]?.id === selected.id }"
            :data-slot="slot - 1"
            data-testid="quickslot-assign-slot"
            :title="quickslots[slot - 1] ? t('item.quickslotTitle', { slot, item: displayItem(quickslots[slot - 1]!).name }) : t('item.quickslotEmpty', { slot })"
            @click="emit('assignSlot', slot - 1)"
          >{{ slot }}</button>
          <button type="button" class="quickslot-assign-next" data-testid="quickslot-assign-next" @click="emit('assignNext')">{{ t('item.nextEmptySlot') }}</button>
          <button v-if="selectedQuickslot >= 0" type="button" class="quickslot-assign-clear" data-testid="quickslot-clear" @click="emit('clearQuickslot')">{{ t('item.clearSlot', { slot: selectedQuickslot + 1 }) }}</button>
        </div>
        <button v-if="selected.components.some(component => component.typeId === 'content:seal-attachment')" data-testid="item-seal-detach" :disabled="!canAct" class="item-action" @click="emit('command', { type: 'seal-detach' })">{{ t('item.detachSeal') }}</button>
        <button v-if="selected.location.kind === 'equipped' && selected.location.slot === 'armor' && state.hero.armorAbility" data-testid="item-class-armor-transfer" :disabled="!canAct" class="item-action" @click="emit('command', { type: 'class-armor-transfer' })">{{ t('item.transferUpgrade') }}</button>
        <button v-if="selected.typeId === 'item:broken-seal'" data-testid="item-seal-affix" :disabled="!canAct" class="item-action" @click="emit('command', { type: 'seal-affix' })">{{ t('item.fixToArmor') }}</button>
        <button v-if="selected.typeId === 'item:broken-seal'" data-testid="item-seal-transfer" :disabled="!canAct" class="item-action" @click="emit('command', { type: 'seal-transfer' })">{{ t('item.transferGlyph') }}</button>
        <button v-if="selected.location.kind === 'inventory'" data-testid="item-journal-note" :disabled="!canAct" class="item-action" @click="emit('addNote')">{{ t('item.addNote') }}</button>
        <button v-if="selected.location.kind === 'inventory' && hasBaseActions(selected)" data-testid="item-drop" :disabled="!canAct" class="item-action" @click="emit('drop')">{{ t('item.drop') }}</button>
      </aside>
    </div>
  </section>
</template>