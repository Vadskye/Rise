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
 * Ticks delayed damage entries triggered by `combatantId`'s turn end (either
 * `source_turn_end` where `sourceId === combatantId` or `target_turn_end` where
 * `targetId === combatantId`).
 *
 * Decrements `turnsRemaining`; when it reaches `<= 0`, removes the entry.
 * If the target is missing or `defeated`, safely drops the entry without
 * returning it as triggered. Otherwise returns the triggered entries.
 */
export function tickDelayedEffects(
  state: FightState,
  combatantId: string,
  _rng?: SeededRng,
): DelayedDamageEntry[] {
  const triggered: DelayedDamageEntry[] = [];
  const surviving: DelayedDamageEntry[] = [];

  for (const entry of state.delayedEffects) {
    const shouldTick =
      (entry.tickOn === 'source_turn_end' && entry.sourceId === combatantId) ||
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
