/*
 * Bestiary encounter projection from engine events.
 *
 * Upstream `Bestiary` counts:
 *   - `Mob.destroy` -> `Bestiary.setSeen(getClass()); countEncounter(getClass())`
 *     (skipped while `Bestiary.skipCountingEncounters` is set, e.g. boss minion
 *     cleanup);
 *   - `Trap.activate` -> `setSeen` + `countEncounter` (the port emits a `log`
 *     event with `action: 'trap'` and the trap type id);
 *   - `Plant.activate` -> `setSeen` + `countEncounter` (the port emits a
 *     `terrain` event with `action: 'plant-trigger'` and the plant kind).
 *
 * This module only normalizes events into `{ id, count }` entries; the profile
 * store is the browser adapter's job. No DOM, storage or timer dependencies.
 */
import type { DomainEvent } from '../../game/contracts'
import { canonicalBestiaryId } from '../../game/bestiary'

export interface BestiaryEncounter {
	readonly id: string
	/** The entity was seen even when the counter does not increase (trap/plant). */
	readonly seen: boolean
	readonly count: number
}

interface EventLike {
	readonly type: string
	readonly targetId: number | null
	readonly data?: Record<string, unknown>
}

/**
 * `events` are the engine events of one dispatched command. `mobs` resolves a
 * death target id to its type id; unknown or non-mob deaths are ignored.
 */
export function bestiaryEncountersFromEvents(
	events: readonly EventLike[],
	mobs: readonly { readonly id: number; readonly typeId: string; readonly alignment?: 'ally' | 'neutral' | 'enemy' }[],
): readonly BestiaryEncounter[] {
	const totals = new Map<string, { seen: boolean; count: number }>()
	const add = (rawId: string, count: number): void => {
		if (!rawId) return
		// `Bestiary.classConversions`: internal variants (boss minions, vault
		// variants, Necromancer skeletons, quest trap subclasses) are recorded
		// against their base catalogue row.
		const id = canonicalBestiaryId(rawId)
		const current = totals.get(id) ?? { seen: false, count: 0 }
		current.seen = true
		current.count += count
		totals.set(id, current)
	}
	for (const event of events) {
		if (event.type === 'buff' && event.data?.action === 'bestiary-seen' && typeof event.data.typeId === 'string') {
			// `Bestiary.setSeen`/`countEncounter` from AllyBuff.affectAndLoot,
			// Ratmogrify's restore and the CrystalGuardian collapse.
			// `count: 0` is a pure `setSeen` marker (NPC sight, ReclaimTrap store);
			// omitting it keeps the existing ally/restore event at one encounter.
			add(event.data.typeId, Math.max(0, Math.trunc(Number(event.data.count ?? 1))))
			continue
		}
		if (event.type === 'death' && event.targetId !== null) {
			const mob = mobs.find(entry => entry.id === event.targetId)
			if (!mob?.typeId.startsWith('mob:')) continue
			// `Mob.destroy` records only enemies. Converted allies and neutral
			// characters are handled by their own `setSeen` call sites.
			if (mob.alignment !== undefined && mob.alignment !== 'enemy') continue
			// `setSeen` still runs while `Bestiary.skipCountingEncounters` is set;
			// only the encounter counter is suppressed.
			add(mob.typeId, event.data?.skipBestiary === true ? 0 : 1)
			continue
		}
		if (event.type === 'log' && event.data?.action === 'trap' && typeof event.data.typeId === 'string') {
			add(event.data.typeId, 1)
			continue
		}
		if (event.type === 'terrain' && event.data?.action === 'plant-trigger' && typeof event.data.kind === 'string') {
			add(`plant:${event.data.kind}`, 1)
		}
	}
	return [...totals.entries()].map(([id, entry]) => ({ id, seen: entry.seen, count: entry.count }))
}

/** Compile-time guard that the projection accepts real engine events. */
export type BestiaryProjectionEvent = Pick<DomainEvent, 'type' | 'targetId' | 'data'>
