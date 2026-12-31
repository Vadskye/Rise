/**
 * Feat standard-action clause and level-upgrade patterns (Layer 3, pure).
 * Combined into a single validated registry in `parser/clause_patterns.ts`.
 */

import type { PatternDef } from '@src/compiler/pattern_dsl';
import {
  effectCapture,
  intCapture,
  parseDiceToken,
  pat,
  signedModifier,
  strCapture,
  type ParsedClauseItem,
} from '@src/compiler/parser/patterns/shared';

/** Feat standard-action and level-upgrade clause pattern definitions. */
export const FEAT_STANDARD_ACTION_PATTERNS: readonly PatternDef<ParsedClauseItem>[] = [
  // --- Battle Command ---
  pat(
    'boon_target_effect_accuracy_until_next',
    'the target becomes {e1:effect} and gains a + {acc:int} accuracy bonus until your next turn',
    (m) => ({
      kind: 'ally_boon_target',
      targetScope: 'ally',
      effects: [effectCapture(m, 'e1')],
      duration: 'brief',
      accuracyBonus: intCapture(m, 'acc'),
    }),
    { priorityGroup: 'target_effect_state', priority: 15 },
  ),

  // --- Versatile Blow ---
  pat(
    'versatile_blow_choose_mode',
    'make a strike and choose either precision or power',
    () => ({
      kind: 'variant_versatile_choice',
    }),
    { priorityGroup: 'make_strike', priority: 10 },
  ),
  pat(
    'versatile_blow_precision',
    'if you choose precision , you gain a {sign:sign} {amount:int} accuracy bonus',
    (m) => ({
      kind: 'versatile_precision_bonus',
      accuracyBonus: signedModifier(m, 'sign', 'amount'),
    }),
  ),
  pat(
    'versatile_blow_power',
    'if you choose power , the strike deals extra damage equal to [hasHalf: half] your power',
    (m) => ({
      kind: 'versatile_power_extra_damage',
      powerFactor: m.flags.hasHalf ? 0.5 : 1,
    }),
  ),
  pat(
    'rank_versatile_blow_power_factor',
    '{sign:sign} {acc:int} accuracy , or {dice:dice} + [hasHalf: half] power extra damage',
    (m) => ({
      kind: 'rank_versatile_blow_upgrade',
      accuracyBonus: signedModifier(m, 'sign', 'acc'),
      extraDamageDice: parseDiceToken(strCapture(m, 'dice')),
      extraDamagePowerFactor: m.flags.hasHalf ? 0.5 : 1,
    }),
    { priorityGroup: 'rank_versatile_blow', priority: 5 },
  ),
  pat(
    'rank_versatile_blow_power_per_die',
    '{sign:sign} {acc:int} accuracy , or {dice:dice} + {perDie:dice} per {divisor:int} power extra damage',
    (m) => {
      const rawPerDie = strCapture(m, 'perDie');
      const diceMatch = /^(\d+)d(\d+)$/i.exec(rawPerDie);
      const count = diceMatch ? Number.parseInt(diceMatch[1], 10) : 0;
      const dieSize = diceMatch ? Number.parseInt(diceMatch[2], 10) : 0;
      const powerDivisor = intCapture(m, 'divisor');
      if (count !== 1 || dieSize < 2 || powerDivisor < 1) {
        throw new Error(
          `Invalid power-per-die extra damage specification: "${rawPerDie} per ${powerDivisor} power".`,
        );
      }
      return {
        kind: 'rank_versatile_blow_upgrade',
        accuracyBonus: signedModifier(m, 'sign', 'acc'),
        extraDamageDice: parseDiceToken(strCapture(m, 'dice')),
        extraDamagePowerPerDie: { dieSize, powerDivisor },
      };
    },
    { priorityGroup: 'rank_versatile_blow', priority: 10 },
  ),

  // --- Healing Touch ---
  pat(
    'heal_choose_self_or_living_ally_touch',
    'choose yourself or a living ally you touch',
    () => ({
      kind: 'ally_boon_target',
      targetScope: 'ally',
    }),
  ),
  pat(
    'heal_target_regains_dice',
    'the target regains {dice:dice} hit points',
    (m) => ({
      kind: 'heal_clause',
      targetScope: 'ally',
      dice: parseDiceToken(strCapture(m, 'dice')),
      powerMultiplier: 0,
      self: false,
    }),
    { priorityGroup: 'spell_heal_target', priority: 5 },
  ),
  // Unmodeled skill-check rider: Healing Touch performs a Medicine check to remove poisons (DV 10 + 2 * rank).
  pat('heal_medicine_check_rider', 'in addition , make a medicine check', () => ({
    kind: 'heal_medicine_poison_rider_note',
  })),
  pat(
    'heal_poison_removal_dv_rider',
    'for each poison on the target , if your check result beats a difficulty value equal to {base:int} + twice its rank , the effect is removed',
    () => ({
      kind: 'heal_medicine_poison_rider_note',
    }),
  ),

  // --- Regenerative Recovery ---
  pat('heal_you_regain_dice', 'you regain {dice:dice} hit points', (m) => ({
    kind: 'heal_clause',
    targetScope: 'self',
    dice: parseDiceToken(strCapture(m, 'dice')),
    powerMultiplier: 0,
    self: true,
  })),
  pat(
    'heal_double_if_vital_wound_since_last_turn',
    'if you gained any vital wounds since your last turn , your healing with this ability is doubled',
    () => ({
      kind: 'heal_double_if_vital_wound',
    }),
  ),
  pat(
    'heal_defer_excess_to_end_of_next_turn',
    'if this would heal you above your maximum hit points , any excess healing applies at the end of your next turn',
    () => ({
      kind: 'heal_defer_excess_to_end_of_next_turn',
    }),
  ),
  pat('heal_excess_lost_note', 'any excess healing at that point is lost', () => ({
    kind: 'heal_excess_lost_note',
  })),

  // --- Shared healing level upgrade (Healing Touch & Regenerative Recovery) ---
  pat('rank_healing_increases_to_dice', 'the healing increases to {dice:dice} hit points', (m) => ({
    kind: 'rank_heal_dice',
    dice: parseDiceToken(strCapture(m, 'dice')),
  })),
];
