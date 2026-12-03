<script setup lang="ts">
import { ref } from 'vue'
import type { ItemState } from '../../game/contracts'
import ItemIcon from './ItemIcon.vue'
import GameIcon from './GameIcon.vue'
import { itemPresentation } from './presentation'
import { useItemAppearances } from './item-appearance-context'

export interface TradeEntry { readonly item: ItemState; readonly value: number }
export interface TradeBuy { readonly item: ItemState; readonly price: number }
export interface TradeSteal { readonly chance: number; readonly chargesToUse: number }

const appearances = useItemAppearances()
function present(item: ItemState) { return itemPresentation(item, appearances.value?.[item.typeId] ?? null) }

const props = defineProps<{
  mode: 'buy' | 'sell'
  gold: number
  canAct: boolean
  buy: TradeBuy | null
  steal: TradeSteal | null
  sell: readonly TradeEntry[]
  buyback: readonly TradeEntry[]
}>()
const emit = defineEmits<{ buy: []; steal: []; sell: [item: ItemState, quantity?: number]; buyback: [item: ItemState] }>()
// `WndTradeItem` warns before an uncertain theft; certain thefts fire directly.
const stealArmed = ref(false)
function trySteal() {
  if (!props.steal || !props.canAct) return
  if (props.steal.chance >= 1 || stealArmed.value) { stealArmed.value = false; emit('steal'); return }
  stealArmed.value = true
}
</script>

<template>
  <section comp-name="ShopTradeWindow" data-testid="trade-panel" :data-trade="mode" class="trade-panel">
    <template v-if="mode === 'buy'">
      <div v-if="buy" class="trade-item" data-testid="trade-item">
        <ItemIcon :item="buy.item" :scale="4" />
        <div class="trade-info">
          <strong data-testid="trade-item-name">{{ present(buy.item).name }}</strong>
          <span class="trade-price" data-testid="trade-price"><GameIcon name="coin" /> {{ buy.price }}</span>
          <small>持有金币 {{ gold }}</small>
        </div>
      </div>
      <div class="button-row">
        <button class="primary" data-testid="trade-buy" :disabled="!canAct || !buy || buy.price > gold" @click="emit('buy')">购买{{ buy ? ` (${buy.price})` : '' }}</button>
      </div>
      <p v-if="buy && buy.price > gold" class="warning callout">金币不足。</p>
      <template v-if="steal">
        <div class="button-row">
          <button data-testid="trade-steal" :disabled="!canAct" @click="trySteal">以{{ Math.min(100, Math.floor(steal.chance * 100)) }}%成功率偷窃（消耗 {{ steal.chargesToUse }} 充能）</button>
        </div>
        <div v-if="stealArmed" class="warning callout" data-testid="trade-steal-warning">
          <p>你的袖章充能无法保证稳妥地窃取这件道具。一旦失败，店主就会关店跑路。你确定要尝试继续窃取吗？</p>
          <div class="button-row">
            <button class="primary" data-testid="trade-steal-confirm" :disabled="!canAct" @click="trySteal">是的，我确定</button>
            <button data-testid="trade-steal-cancel" @click="stealArmed = false">不，我改主意了</button>
          </div>
        </div>
      </template>
      <p class="muted">站在商店格上购买；离开后窗口关闭。</p>
    </template>
    <template v-else>
      <p class="section-lead">选择要出售的物品；出售获得该物品的价值。持有金币 <span class="trade-price" data-testid="trade-gold"><GameIcon name="coin" /> {{ gold }}</span></p>
      <div v-if="sell.length" class="trade-list">
        <template v-for="entry in sell" :key="entry.item.id">
          <button v-if="entry.item.quantity > 1" data-testid="trade-sell-one" :data-item-id="entry.item.id" :disabled="!canAct" @click="emit('sell', entry.item, 1)">
            <ItemIcon :item="entry.item" :scale="2" />
            <span>{{ present(entry.item).name }} ×1</span>
            <small><GameIcon name="coin" /> {{ Math.floor(entry.value / entry.item.quantity) }}</small>
          </button>
          <button data-testid="trade-sell-item" :data-item-id="entry.item.id" :disabled="!canAct" @click="emit('sell', entry.item)">
            <ItemIcon :item="entry.item" :scale="2" />
            <span>{{ present(entry.item).name }}{{ entry.item.quantity > 1 ? ` ×${entry.item.quantity}` : '' }}</span>
            <small><GameIcon name="coin" /> {{ entry.value }}</small>
          </button>
        </template>
      </div>
      <p v-else class="empty-note">没有可出售的物品。</p>
      <template v-if="buyback.length">
        <div class="section-head"><h3>回购</h3><span class="muted">最近出售的 3 件</span></div>
        <div class="trade-list">
          <button v-for="entry in buyback" :key="entry.item.id" data-testid="trade-buyback-item" :data-item-id="entry.item.id" :disabled="!canAct || entry.value > gold" @click="emit('buyback', entry.item)">
            <ItemIcon :item="entry.item" :scale="2" />
            <span>{{ present(entry.item).name }}</span>
            <small><GameIcon name="coin" /> {{ entry.value }}</small>
          </button>
        </div>
      </template>
      <p class="muted">需要紧邻店主。补货尚未实现；偷窃、受击警告、逃跑与对话已接入。</p>
    </template>
  </section>
</template>
