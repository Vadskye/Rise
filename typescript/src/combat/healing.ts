import type {
  CombatantRuntimeState,
  CombatantSnapshot,
  VitalWoundEffect,
} from '@src/combat/combat_types';
import { updateStaminaPenalty } from '@src/combat/vital_wounds';

/**
 * Applies healing to a combatant's HP, capped at `snapshot.maxHp`.
 * Raises negative HP without clearing `isDying`, `defeated`, or `isDead`.
 * Returns the actual amount healed (0 if `amount <= 0` or already at max HP).
 */
export function applyHealing(
  combatant: CombatantRuntimeState,
  snapshot: CombatantSnapshot,
  amount: number,
): number {
  if (amount <= 0) {
    return 0;
  }

  const previousHp = combatant.hp;
  combatant.hp = Math.min(snapshot.maxHp, combatant.hp + amount);
  return Math.max(0, combatant.hp - previousHp);
}

/**
 * Removes up to `count` vital wounds from a combatant.
 * - Safe no-op on empty `wounds[]` or `count <= 0`.
 * - Defaults to LIFO removal when `indices` is omitted.
 * - Removing `'max_stamina_minus_2'` restores `stamina.effectiveMax` by `+2`
 *   capped at `snapshot.maxStamina` without altering `stamina.current`, then
 *   calls `updateStaminaPenalty(combatant)`.
 */
export function removeVitalWounds(
  combatant: CombatantRuntimeState,
  snapshot: CombatantSnapshot,
  count: number,
  indices?: readonly number[],
): VitalWoundEffect[] {
  const wounds = combatant.vitalWounds.wounds;
  if (count <= 0 || wounds.length === 0) {
    return [];
  }

  const removed: VitalWoundEffect[] = [];

  if (indices === undefined) {
    const toRemove = Math.min(count, wounds.length);
    for (let i = 0; i < toRemove; i++) {
      const wound = wounds.pop();
      if (wound !== undefined) {
        removed.push(wound);
      }
    }
  } else {
    const validUniqueIndices: number[] = [];
    const seen = new Set<number>();
    for (const index of indices) {
      if (Number.isInteger(index) && index >= 0 && index < wounds.length && !seen.has(index)) {
        seen.add(index);
        validUniqueIndices.push(index);
      }
      if (validUniqueIndices.length >= count) {
        break;
      }
    }

    // Splice from highest index to lowest so remaining indices stay valid.
    validUniqueIndices.sort((a, b) => b - a);
    for (const index of validUniqueIndices) {
      const [wound] = wounds.splice(index, 1);
      if (wound !== undefined) {
        removed.push(wound);
      }
    }
  }

  for (const wound of removed) {
    if (wound === 'max_stamina_minus_2') {
      combatant.stamina.effectiveMax = Math.min(
        snapshot.maxStamina,
        combatant.stamina.effectiveMax + 2,
      );
      updateStaminaPenalty(combatant);
    }
  }

  return removed;
}
