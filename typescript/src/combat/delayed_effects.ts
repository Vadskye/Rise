import type { DelayedDamageEntry, FightState, SeededRng } from '@src/combat/combat_types';

export type DelayedDamageSpec = Omit<DelayedDamageEntry, 'entryId'>;

/**
 * Queues a delayed damage entry with a unique `entryId` on `state.delayedEffects`.
 */
export function queueDelayedDamage(
  state: FightState,
  entry: DelayedDamageSpec,
): DelayedDamageEntry {
  const queued: DelayedDamageEntry = {
    ...entry,
    entryId: `delayed_${state.nextEffectOrder++}`,
  };
  state.delayedEffects.push(queued);
  return queued;
}

/**
 * Ticks delayed damage entries triggered by `combatantId`'s turn start or turn end:
 * - `phase === 'start'`: ticks `source_turn_start` where `sourceId === combatantId`.
 * - `phase === 'end'` (default): ticks `source_turn_end` where `sourceId === combatantId`
 *   or `target_turn_end` where `targetId === combatantId`.
 *
 * Invariant: entries whose target is missing/defeated (or whose source is missing/defeated
 * for `reactiveAttack` entries) are dropped cleanly without triggering.
 */
export function tickDelayedEffects(
  state: FightState,
  combatantId: string,
  _rng?: SeededRng,
  phase: 'start' | 'end' = 'end',
): DelayedDamageEntry[] {
  const triggered: DelayedDamageEntry[] = [];
  const surviving: DelayedDamageEntry[] = [];

  for (const entry of state.delayedEffects) {
    const shouldTick =
      phase === 'start'
        ? entry.tickOn === 'source_turn_start' && entry.sourceId === combatantId
        : (entry.tickOn === 'source_turn_end' && entry.sourceId === combatantId) ||
          (entry.tickOn === 'target_turn_end' && entry.targetId === combatantId);

    if (!shouldTick) {
      surviving.push(entry);
      continue;
    }

    entry.turnsRemaining -= 1;
    if (entry.turnsRemaining > 0) {
      surviving.push(entry);
      continue;
    }

    const target = state.combatants[entry.targetId];
    if (!target || target.defeated) {
      continue;
    }
    if (entry.reactiveAttack) {
      const source = state.combatants[entry.sourceId];
      if (!source || source.defeated) {
        continue;
      }
    }

    triggered.push(entry);
  }

  state.delayedEffects = surviving;
  return triggered;
}

/**
 * Removes all queued delayed damage entries targeting `targetId`.
 */
export function clearDelayedEffectsForTarget(
  state: FightState,
  targetId: string,
): DelayedDamageEntry[] {
  const removed: DelayedDamageEntry[] = [];
  const surviving: DelayedDamageEntry[] = [];

  for (const entry of state.delayedEffects) {
    if (entry.targetId === targetId) {
      removed.push(entry);
    } else {
      surviving.push(entry);
    }
  }

  state.delayedEffects = surviving;
  return removed;
}
