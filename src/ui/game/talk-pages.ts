/*
 * Quest/shopkeeper dialogue pages. Upstream opens `WndTitledMessage` with a
 * list of pages (`Blacksmith`, `Wandmaker` and `Imp` v4 pass `pages`); older
 * emitters only carry `text`, `textKeys` or `messageKey`. This module turns one
 * log entry into the page list `TalkPanel` renders, including the Imp v4 case
 * where the `WndQuest` page and the `tell()` page are two separate entries.
 */
import { hasMessage, messageText } from './messages'

export interface TalkLogEntry {
	readonly args: Record<string, unknown>
}

function resolvePage(raw: { messageKey?: unknown; text?: unknown } | undefined): string {
	if (!raw) return ''
	if (typeof raw.text === 'string') return raw.text
	const key = typeof raw.messageKey === 'string' ? raw.messageKey : ''
	return key && hasMessage(key) ? messageText(key) : ''
}

function resolveKeys(entry: TalkLogEntry): string[] {
	if (typeof entry.args.text === 'string') return [entry.args.text]
	const keys = Array.isArray(entry.args.textKeys)
		? entry.args.textKeys.map(String)
		: typeof entry.args.messageKey === 'string' ? [entry.args.messageKey] : []
	const joined = keys.filter(key => hasMessage(key)).map(key => messageText(key)).join('\n\n')
	return joined ? [joined] : []
}

/** Pages carried by one dialogue log entry, in upstream display order. */
export function talkEntryPages(entry: TalkLogEntry): string[] {
	if (Array.isArray(entry.args.pages)) {
		const pages = (entry.args.pages as unknown[])
			.map(page => resolvePage(page as { messageKey?: unknown; text?: unknown }))
			.filter(Boolean)
		if (pages.length) return pages
	}
	return resolveKeys(entry)
}

/**
 * Pages for the newest talk entry of `entries` (newest first). Imp v4 emits the
 * WndQuest page first and the tell() page second, so the older sibling is
 * prepended instead of being lost.
 */
export function dialoguePages(entries: readonly TalkLogEntry[]): string[] {
	const entry = entries[0]
	if (!entry) return []
	const pages = talkEntryPages(entry)
	if (entry.args.questIntro !== true) return pages
	const previous = entries.slice(1).find(candidate =>
		candidate.args.questIntro === true && candidate.args.npcTypeId === entry.args.npcTypeId)
	return previous ? [...talkEntryPages(previous), ...pages] : pages
}