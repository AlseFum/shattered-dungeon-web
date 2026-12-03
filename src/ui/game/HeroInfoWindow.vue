<script setup lang="ts">
/*
 * WndHeroInfo — four-tab class reference window.
 *
 * Upstream `windows/WndHeroInfo.java` builds a WndTabbed window whose height is
 * the tallest tab (min 125 game px, width 120). Tabs, in order:
 *   class starting item — class title + description paragraphs with kit icons
 *   Icons.TALENT        — class T1/T2 talents (T3 belongs to subclasses)
 *   Tengu's mask        — subclass short descriptions (BOSS_SLAIN_2)
 *   King's crown        — armor ability short descriptions (BOSS_SLAIN_4)
 * The subclass and armor rows open WndInfoSubclass / WndInfoArmorAbility, which
 * append the relevant T3/T4 talent tier; this component renders those details
 * in-place so the Web dialog stays one layer deep.
 */
import { computed, ref } from 'vue'
import type { ArmorAbilityId, HeroClass, SubclassId } from '../../game/contracts'
import { TALENT_DEFINITIONS } from '../../game/talent-data'
import { tierTalents, type TalentId } from '../../game/talents'
import { hasMessage, messageText } from './messages'
import TalentIcon from './TalentIcon.vue'
import WindowIcon from './WindowIcon.vue'
import { interfaceIcon, type WindowIconSpec } from './window-icons'
import {
  ARMOR_ABILITY_INFO,
  HERO_INFO_CLASSES,
  HERO_SUBCLASSES,
  armorAbilityCost,
  classArmorAbilities,
  classParagraphs,
  heroInfoHtml,
} from './hero-info-content'
import { t } from './i18n'

const props = withDefaults(defineProps<{
  heroClass: HeroClass
  subclass?: SubclassId | null
  armorAbility?: ArmorAbilityId | null
  /** Badges.BOSS_SLAIN_2, or developer mode. */
  subclassUnlocked?: boolean
  /** Badges.BOSS_SLAIN_4, or developer mode. */
  armorUnlocked?: boolean
}>(), {
  subclass: null,
  armorAbility: null,
  subclassUnlocked: false,
  armorUnlocked: false,
})
const emit = defineEmits<{ close: [] }>()

type TabKind = 'class' | 'talents' | 'subclasses' | 'abilities'
type Detail =
  | { kind: 'subclass'; id: SubclassId }
  | { kind: 'ability'; id: ArmorAbilityId }
  | { kind: 'talent'; id: TalentId }

const selectedTab = ref<TabKind>('class')
const detail = ref<Detail | null>(null)

const classContent = computed(() => HERO_INFO_CLASSES[props.heroClass])
const classTitle = computed(() => messageText(classContent.value.titleKey))
const paragraphs = computed(() => classParagraphs(messageText(classContent.value.descKey)))
const classSubclasses = computed(() => HERO_SUBCLASSES[props.heroClass])
const abilityIds = computed(() => classArmorAbilities(props.heroClass))

const tabs = computed(() => {
  const list: { kind: TabKind; label: string; icon: WindowIconSpec }[] = [
    { kind: 'class', label: classTitle.value, icon: classContent.value.tabIcon },
    { kind: 'talents', label: messageText('windows.wndheroinfo.talents'), icon: interfaceIcon('talent') },
  ]
  if (props.subclassUnlocked) list.push({ kind: 'subclasses', label: messageText('windows.wndheroinfo.subclasses'), icon: { kind: 'item', typeId: 'item:tengus-mask' } })
  if (props.armorUnlocked) list.push({ kind: 'abilities', label: messageText('windows.wndheroinfo.abilities'), icon: { kind: 'item', typeId: 'item:kings-crown' } })
  return list
})

const classTalents = computed(() => {
  const rows: { tier: number; ids: readonly TalentId[] }[] = []
  for (const tier of [1, 2] as const) {
    const ids = tierTalents(props.heroClass, props.subclass ?? undefined, tier)
    if (ids.length) rows.push({ tier, ids })
  }
  return rows
})

const subclassRows = computed(() => classSubclasses.value.map(id => ({
  id,
  title: messageText(`actors.hero.herosubclass.${id}`),
  short: messageText(`actors.hero.herosubclass.${id}_short_desc`),
})))

const abilityRows = computed(() => abilityIds.value.map(id => {
  const info = ARMOR_ABILITY_INFO[id]
  return {
    id,
    title: hasMessage(`actors.hero.abilities.${info.heroClass}.${info.slug}.name`)
      ? messageText(`actors.hero.abilities.${info.heroClass}.${info.slug}.name`)
      : info.fallbackName,
    short: messageText(`actors.hero.abilities.${info.heroClass}.${info.slug}.short_desc`),
  }
}))

const detailContent = computed(() => {
  const current = detail.value
  if (!current) return null
  if (current.kind === 'subclass') {
    const talents = tierTalents(props.heroClass, current.id, 3)
    return {
      kind: current.kind,
      icon: { kind: 'subclass', subclass: current.id } as const,
      title: messageText(`actors.hero.herosubclass.${current.id}`),
      body: messageText(`actors.hero.herosubclass.${current.id}_desc`),
      talentTitle: messageText('windows.wndheroinfo.talents'),
      talents,
    }
  }
  if (current.kind === 'ability') {
    const info = ARMOR_ABILITY_INFO[current.id]
    const prefix = `actors.hero.abilities.${info.heroClass}.${info.slug}`
    const costKey = hasMessage(`${prefix}.cost`) ? `${prefix}.cost` : 'actors.hero.abilities.armorability.cost'
    const talents = tierTalents(props.heroClass, props.subclass ?? undefined, 4, current.id)
    return {
      kind: current.kind,
      icon: { kind: 'ability', ability: current.id } as const,
      title: hasMessage(`${prefix}.name`) ? messageText(`${prefix}.name`) : info.fallbackName,
      body: `${messageText(`${prefix}.desc`)}\n\n${messageText(costKey, [armorAbilityCost(current.id)])}`,
      talentTitle: messageText('windows.wndheroinfo.talents'),
      talents,
    }
  }
  const talent = TALENT_DEFINITIONS[current.id]
  return {
    kind: current.kind,
    icon: { kind: 'talent', icon: talent.icon } as const,
    title: talent.title,
    body: talent.description,
    talentTitle: '',
    talents: [],
  }
})

function selectTab(kind: TabKind) {
  selectedTab.value = kind
  detail.value = null
}
function openDetail(next: Detail) {
  detail.value = next
}
function closeDetail() {
  detail.value = null
}
/** Returns true when the detail overlay consumed the back action. */
function close(): boolean {
  if (detail.value) {
    closeDetail()
    return true
  }
  emit('close')
  return false
}
function talentDef(id: TalentId) {
  return TALENT_DEFINITIONS[id]
}
defineExpose({ back: close })
</script>

<template>
  <section comp-name="HeroInfoWindow" class="hero-info-window" data-testid="hero-info-window" :data-hero-class="heroClass" @keydown.esc.stop.prevent="close">
    <div class="hero-info-body">
      <template v-if="selectedTab === 'class'">
        <h3 class="hero-info-title" data-testid="hero-info-title">{{ classTitle }}</h3>
        <div class="hero-info-paragraphs">
          <div v-for="(paragraph, index) in paragraphs" :key="index" class="hero-info-paragraph" :data-testid="`hero-info-paragraph-${index}`">
            <span class="hero-info-kit-icon" aria-hidden="true"><WindowIcon :icon="classContent.paragraphIcons[index] ?? classContent.paragraphIcons[0]!" :scale="2" /></span>
            <p v-html="heroInfoHtml(paragraph)"></p>
          </div>
        </div>
      </template>

      <template v-else-if="selectedTab === 'talents'">
        <h3 class="hero-info-title" data-testid="hero-info-title">{{ messageText('windows.wndheroinfo.talents') }}</h3>
        <p class="hero-info-message">{{ messageText('windows.wndheroinfo.talents_msg') }}</p>
        <div class="hero-info-talent-tiers">
          <div v-for="row in classTalents" :key="row.tier" class="hero-info-talent-tier" :data-testid="`hero-info-talent-tier-${row.tier}`">
            <span class="hero-info-tier-stars" aria-hidden="true"><i v-for="n in (row.tier === 1 ? 2 : 5)" :key="n" /></span>
            <div class="hero-info-talent-grid">
              <button v-for="id in row.ids" :key="id" type="button" class="hero-info-talent" :data-testid="`hero-info-talent-${id}`" :title="talentDef(id).title" :aria-label="talentDef(id).title" @click="openDetail({ kind: 'talent', id })">
                <TalentIcon :icon="talentDef(id).icon" :scale="2" />
              </button>
            </div>
          </div>
        </div>
      </template>

      <template v-else-if="selectedTab === 'subclasses'">
        <h3 class="hero-info-title" data-testid="hero-info-title">{{ messageText('windows.wndheroinfo.subclasses') }}</h3>
        <p class="hero-info-message">{{ messageText('windows.wndheroinfo.subclasses_msg') }}</p>
        <div class="hero-info-rows">
          <div v-for="row in subclassRows" :key="row.id" class="hero-info-row" :data-testid="`hero-info-subclass-${row.id}`">
            <p v-html="heroInfoHtml(row.short)"></p>
            <button type="button" class="hero-info-info" :aria-label="t('ui.heroDetailAria',{title:row.title})" :data-testid="`hero-info-subclass-info-${row.id}`" @click="openDetail({ kind: 'subclass', id: row.id })">
              <WindowIcon :icon="interfaceIcon('info')" :scale="2" />
            </button>
          </div>
        </div>
      </template>

      <template v-else>
        <h3 class="hero-info-title" data-testid="hero-info-title">{{ messageText('windows.wndheroinfo.abilities') }}</h3>
        <p class="hero-info-message">{{ messageText('windows.wndheroinfo.abilities_msg') }}</p>
        <div class="hero-info-rows">
          <div v-for="row in abilityRows" :key="row.id" class="hero-info-row" :data-testid="`hero-info-ability-${row.id}`">
            <p v-html="heroInfoHtml(row.short)"></p>
            <button type="button" class="hero-info-info" :aria-label="t('ui.heroDetailAria',{title:row.title})" :data-testid="`hero-info-ability-info-${row.id}`" @click="openDetail({ kind: 'ability', id: row.id })">
              <WindowIcon :icon="interfaceIcon('info')" :scale="2" />
            </button>
          </div>
        </div>
      </template>
    </div>

    <div class="hero-info-tabbar" role="tablist" :aria-label="classTitle">
      <button v-for="tab in tabs" :key="tab.kind" type="button" role="tab" class="hero-info-tab" :class="{ active: selectedTab === tab.kind }" :aria-selected="selectedTab === tab.kind" :aria-label="tab.label" :data-testid="`hero-info-tab-${tab.kind}`" @click="selectTab(tab.kind)">
        <WindowIcon :icon="tab.icon" :scale="2" />
      </button>
    </div>

    <button v-if="!detail" type="button" class="hero-info-close" data-testid="hero-info-close" :aria-label="t('ui.closeHeroInfo')" @click="close">×</button>

    <div v-if="detailContent" class="hero-info-detail" data-testid="hero-info-detail" :data-detail-kind="detailContent.kind">
      <div class="hero-info-detail-head">
        <WindowIcon :icon="detailContent.icon" :scale="2" />
        <h3 data-testid="hero-info-detail-title">{{ detailContent.title }}</h3>
        <button type="button" class="hero-info-detail-close" data-testid="hero-info-detail-back" :aria-label="t('common.back')" @click="closeDetail">×</button>
      </div>
      <p class="hero-info-detail-body" data-testid="hero-info-detail-body" v-html="heroInfoHtml(detailContent.body)"></p>
      <template v-if="detailContent.talents.length">
        <h4>{{ detailContent.talentTitle }}</h4>
        <div class="hero-info-talent-grid">
          <button v-for="id in detailContent.talents" :key="id" type="button" class="hero-info-talent" :data-testid="`hero-info-detail-talent-${id}`" :title="talentDef(id).title" :aria-label="talentDef(id).title" @click="openDetail({ kind: 'talent', id })">
            <TalentIcon :icon="talentDef(id).icon" :scale="2" />
          </button>
        </div>
      </template>
    </div>
  </section>
</template>
