/*
 * Upstream `WelcomeScene` greets the player with the game version and the
 * current "what's new" list on first launch and after an update. The Web port
 * has no changelog service, so it greets once per `APP_VERSION` and points at
 * the title screen's 改动 panel instead of inventing release notes.
 */
import { t } from './i18n'

export const WELCOME_STORAGE_KEY = 'shattered-dungeon-web:welcome:v1'

/** `first-run` = no welcome was ever dismissed; `updated` = version changed. */
export type WelcomeDecision = 'first-run' | 'updated'

function storageOrNull(): Storage | null {
	try {
		return typeof localStorage === 'undefined' ? null : localStorage
	} catch {
		return null
	}
}

/**
 * Returns the greeting to show for `version`, or null when this version was
 * already acknowledged. A storage failure shows nothing rather than repeating
 * the dialog on every load.
 */
export function pendingWelcome(version: string, storage: Storage | null = storageOrNull()): WelcomeDecision | null {
	if (!storage) return null
	let seen: string | null
	try {
		seen = storage.getItem(WELCOME_STORAGE_KEY)
	} catch {
		return null
	}
	if (seen === null) return 'first-run'
	return seen === version ? null : 'updated'
}

/** Record that this version's greeting was dismissed; safe to call repeatedly. */
export function markWelcomeSeen(version: string, storage: Storage | null = storageOrNull()): void {
	try {
		storage?.setItem(WELCOME_STORAGE_KEY, version)
	} catch {
		/* storage is optional: a blocked write only repeats the greeting */
	}
}

/** Greeting paragraphs, mirroring the WelcomeScene copy/version layout. */
export function welcomeParagraphs(decision: WelcomeDecision, version: string): readonly string[] {
	const intro = decision === 'first-run'
		? t('welcome.firstRun', { version })
		: t('welcome.updated', { version })
	return [intro, t('welcome.pitch'), t('welcome.tipDesktop'), t('welcome.tipMobile'), t('welcome.unofficial')]
}