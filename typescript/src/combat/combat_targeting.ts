import type { FightState } from '@src/combat/combat_types';
import { getVitalWoundModifiers } from '@src/combat/vital_wounds';

function getEffectiveArmorDefense(targetId: string, state: FightState): number {
  const snapshot = state.snapshots[targetId];
  const combatant = state.combatants[targetId];
  const vwMods = getVitalWoundModifiers(combatant.vitalWounds.wounds);
  const hasDazedOrConfused = combatant.effects.some(
    (e) => e.effectId === 'dazed' || e.effectId === 'confused',
  );
  return snapshot.defenses.armor_defense + vwMods.defenses + (hasDazedOrConfused ? -2 : 0);
}

/**
 * Selects a target ID from `targetIds` using the attacker's targetPreference and seeded RNG.
 */
export function selectTarget(
  attackerId: string,
  targetIds: readonly string[],
  state: FightState,
): string {
  const logic = state.snapshots[attackerId].targetPreference;

  if (logic === 'Random') {
    const index = Math.floor(state.rng.next() * targetIds.length);
    return targetIds[index];
  }
  if (logic === 'Vulnerable') {
    // Sort by effective armor_defense (lowest first), then by current HP (lowest first).
    const sorted = [...targetIds].sort((a, b) => {
      const defA = getEffectiveArmorDefense(a, state);
      const defB = getEffectiveArmorDefense(b, state);
      if (defA !== defB) {
        return defA - defB;
      }

      return state.combatants[a].hp - state.combatants[b].hp;
    });
    return sorted[0];
  }
  if (logic === 'Ordered') {
    return targetIds[0];
  }

  throw new Error(`Unknown target preference: ${logic}`);
}
