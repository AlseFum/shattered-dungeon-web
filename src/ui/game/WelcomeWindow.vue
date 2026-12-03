<script setup lang="ts">
/*
 * `WelcomeScene`: one greeting per game version. Upstream opens it from the
 * title flow and shows the version plus the current update notes; this port
 * keeps the greeting and hands the update list off to the 改动 panel, because
 * it has no changelog feed. Closing records the version, so the window appears
 * again only after `APP_VERSION` changes.
 */
import { computed, onMounted, ref } from 'vue'
import { markWelcomeSeen, welcomeParagraphs, type WelcomeDecision } from './welcome-content'
import { t } from './i18n'

const props = defineProps<{ version: string; decision: WelcomeDecision }>()
const emit = defineEmits<{ close: []; changes: [] }>()
const dialogEl = ref<HTMLDialogElement>()
const closeButton = ref<HTMLButtonElement>()
const paragraphs = computed(() => welcomeParagraphs(props.decision, props.version))
const heading = computed(() => props.decision === 'first-run' ? t('welcome.titleFirst') : t('welcome.titleUpdated'))

onMounted(() => {
	const dialog = dialogEl.value
	if (!dialog || dialog.open) return
	dialog.showModal()
	requestAnimationFrame(() => closeButton.value?.focus())
})

function close(): void {
	markWelcomeSeen(props.version)
	const dialog = dialogEl.value
	if (dialog?.open) dialog.close()
	emit('close')
}

function openChanges(): void {
	emit('changes')
	close()
}
</script>

<template>
	<dialog comp-name="WelcomeScene" ref="dialogEl" class="game-dialog welcome-dialog" data-testid="welcome-dialog" aria-labelledby="welcome-title" @cancel.prevent="close" @click.self="close">
		<article class="welcome-window" data-testid="welcome-window" :data-decision="decision">
			<header class="welcome-head">
				<h2 id="welcome-title" data-testid="welcome-title">{{ heading }}</h2>
				<small data-testid="welcome-version">v{{ version }}</small>
			</header>
			<div class="welcome-body">
				<p v-for="(paragraph, index) in paragraphs" :key="index" :data-testid="`welcome-line-${index}`">{{ paragraph }}</p>
			</div>
			<footer class="welcome-footer">
				<button type="button" class="welcome-changes" data-testid="welcome-changes" @click="openChanges">{{ t('welcome.changes') }}</button>
				<button ref="closeButton" type="button" class="welcome-close" data-testid="welcome-close" @click="close">{{ t('welcome.start') }}</button>
			</footer>
		</article>
	</dialog>
</template>