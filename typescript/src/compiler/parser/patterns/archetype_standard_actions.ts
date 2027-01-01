/**
 * Archetype standard-action clause and rank-upgrade patterns (Layer 3, pure).
 * Combined into a single validated registry in `parser/clause_patterns.ts`.
 */

import type { ActionVariantChoiceIR, AdaptiveTagChoice } from '@src/compiler/ast';
import type { PatternDef } from '@src/compiler/pattern_dsl';
import {
  intCapture,
  pat,
  signedModifier,
  strCapture,
  type ParsedClauseItem,
} from '@src/compiler/parser/patterns/shared';

const MULT_WORD_VALUE: Readonly<Record<string, 2 | 3 | 4>> = {
  double: 2,
  triple: 3,
  quadruple: 4,
};

const ALLOWED_INT_WEAPON_MULT: Readonly<Record<string, 2 | 3 | 4 | 5 | 6 | 8>> = {
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '8': 8,
};

const ADAPTIVE_TAG_LABEL: Readonly<Record<AdaptiveTagChoice, string>> = {
  keen: 'Keen',
  impact: 'Impact',
  subdual: 'Subdual',
  sweeping: 'Sweeping',
};

function buildAdaptiveTagChoice(raw: string): ActionVariantChoiceIR {
  const tag = raw.toLowerCase() as AdaptiveTagChoice;
  return {
    label: ADAPTIVE_TAG_LABEL[tag],
    addTag: tag,
  };
}

/** Archetype standard-action and rank-upgrade clause pattern definitions. */
export const ARCHETYPE_STANDARD_ACTION_PATTERNS: readonly PatternDef<ParsedClauseItem>[] = [
  // --- Smite & Elemental Infusion (hybrid power + elemental tag choice + extra damage) ---
  pat(
    'hybrid_power_add_strength',
    'you add [hasHalf: half] your strength to your magical power to determine your total power with this {target:ability|strike}',
    (m) => ({
      kind: 'hybrid_power_strength',
      factor: m.flags.hasHalf ? 0.5 : 1,
    }),
  ),
  pat(
    'rank_hybrid_power_full_strength',
    'you add your full strength instead of half your strength',
    () => ({
      kind: 'rank_hybrid_power_strength',
      factor: 1,
    }),
  ),
  pat(
    'extra_damage_equal_to_power',
    'you deal extra damage equal to [hasHalf: half] your power',
    (m) => ({
      kind: 'rank_extra_damage',
      powerFactor: m.flags.hasHalf ? 0.5 : 1,
    }),
  ),
  pat(
    'alignment_self_damage_note',
    'if the target has your devoted alignment , you take damage equal to half your power ( minimum 1 ) , even if you miss with the strike',
    () => ({
      kind: 'alignment_self_damage_note',
    }),
  ),
  pat(
    'variant_elemental_tag_choice',
    'when you use this ability , it has 1 of the following tags of your choice : air , earth , fire , or water',
    () => ({
      kind: 'variant_tag_choice',
      choices: [{ label: 'Air' }, { label: 'Earth' }, { label: 'Fire' }, { label: 'Water' }],
    }),
  ),

  // --- Disciplined Blow ---
  pat('cannot_explode', 'the attack roll for the strike cannot explode', () => ({
    kind: 'cannot_explode',
  })),
  pat(
    'rank_extra_damage_increases_to_power',
    'the extra damage increases to be equal to [hasHalf: half] your power',
    (m) => ({
      kind: 'rank_extra_damage',
      powerFactor: m.flags.hasHalf ? 0.5 : 1,
    }),
  ),
  pat(
    'rank_extra_damage_increases_to_power_per_die',
    'the extra damage increases to {dice:dice} per {divisor:int} power',
    (m) => {
      const rawDice = strCapture(m, 'dice');
      const diceMatch = /^(\d+)d(\d+)$/i.exec(rawDice);
      const count = diceMatch ? Number.parseInt(diceMatch[1], 10) : 0;
      const dieSize = diceMatch ? Number.parseInt(diceMatch[2], 10) : 0;
      const powerDivisor = intCapture(m, 'divisor');
      if (count !== 1 || dieSize < 2 || powerDivisor < 1) {
        throw new Error(
          `Invalid power-per-die extra damage specification: "${rawDice} per ${powerDivisor} power".`,
        );
      }
      return {
        kind: 'rank_extra_damage_power_per_die',
        dieSize,
        powerDivisor,
      };
    },
  ),

  // --- Adaptive Blow ---
  pat(
    'variant_tag_choice_3',
    'in addition , choose 1 of the following tags : {t1:keen|impact|subdual} , {t2:keen|impact|subdual} , or {t3:keen|impact|subdual}',
    (m) => {
      const t1 = strCapture(m, 't1');
      const t2 = strCapture(m, 't2');
      const t3 = strCapture(m, 't3');
      return {
        kind: 'variant_tag_choice',
        choices: [
          buildAdaptiveTagChoice(t1),
          buildAdaptiveTagChoice(t2),
          buildAdaptiveTagChoice(t3),
        ],
      };
    },
  ),
  // Long is a spatial/non-grid melee weapon tag excluded from variantChoices; Sweeping (1) is supported.
  pat(
    'variant_tag_melee_sweeping',
    'if the strike is a melee strike , you can alternatively choose the long or sweeping ( 1 ) weapon tags',
    () => ({
      kind: 'variant_tag_choice',
      choices: [buildAdaptiveTagChoice('sweeping')],
      append: true,
    }),
  ),
  pat(
    'variant_tag_chosen_benefit',
    'the strike gains the benefit of your chosen tag if it did not already have that tag',
    () => ({
      kind: 'variant_tag_note',
      note: 'chosen_tag_benefit',
    }),
  ),

  // --- Cleansing Discipline ---
  // Uses removeConditions: 99 as a finite sentinel representing "remove all conditions".
  pat('cleanse_all_self', '[hasYou: you] remove all conditions affecting you', () => ({
    kind: 'cleanse_clause',
    count: 99,
    targetScope: 'self',
  })),
  pat(
    'brief_condition_immunity_self',
    '[hasInAdd: in addition ,] you briefly become immune to all conditions',
    () => ({
      kind: 'brief_condition_immunity_self',
    }),
  ),

  // --- Sentinel's Challenge ---
  pat(
    'goaded_upgrade_short_rest',
    'if it was already briefly goaded by you , it becomes goaded by you until it finishes a short rest',
    () => ({
      kind: 'goaded_upgrade_short_rest',
    }),
  ),

  // --- Resilient Blow ---
  pat(
    'brief_half_hp_loss_below_injury_point',
    'as a brief effect , whenever you would lose hit points that are below your injury point , you lose half that many hit points instead ( minimum 1 )',
    () => ({
      kind: 'brief_half_hp_loss_below_injury_point',
    }),
  ),

  // --- Aggravated Violence ---
  pat(
    'conditional_multiplier_damaged_since_last_turn',
    'the strike deals {multWord:double|triple} damage against any creature that dealt damage to you since your last turn',
    (m) => ({
      kind: 'conditional_multiplier',
      requires: 'damaged_you_since_last_turn',
      multiplier: MULT_WORD_VALUE[strCapture(m, 'multWord')] === 3 ? 3 : 2,
    }),
    { priorityGroup: 'strike_mult_followup', priority: 15 },
  ),

  // --- Generalized rank upgrades ---
  // Note: simple `triple/quadruple weapon damage` and `double/triple/quadruple damage` are reused
  // from `strike_mult_followup_weapon` / `strike_mult_followup` via `ability_clause_folder.ts`.
  pat('rank_weapon_mult_int', 'the strike deals {mult:2|3|4|5|6|8} times weapon damage', (m) => ({
    kind: 'rank_weapon_multiplier',
    multiplier: ALLOWED_INT_WEAPON_MULT[strCapture(m, 'mult')],
  })),
  pat(
    'rank_global_mult_always',
    'the strike always deals {multWord:double|triple} damage',
    (m) => ({
      kind: 'rank_global_multiplier',
      multiplier: MULT_WORD_VALUE[strCapture(m, 'multWord')] === 3 ? 3 : 2,
    }),
  ),
  pat(
    'rank_global_mult_instead',
    'the strike deals {multWord:double|triple} damage instead of double damage',
    (m) => ({
      kind: 'rank_global_multiplier',
      multiplier: MULT_WORD_VALUE[strCapture(m, 'multWord')] === 3 ? 3 : 2,
    }),
    { priorityGroup: 'strike_mult_followup', priority: 14 },
  ),
  // Note: `not_injured` is not yet in ConditionalMultiplierRequirement; lowered as globalMultiplier: 2 until rank 6 overrides unconditionally.
  pat(
    'rank_global_mult_if_not_injured',
    'if you [hasAre: are] not injured , the strike deals {multWord:double|triple} damage',
    (m) => ({
      kind: 'rank_global_multiplier',
      multiplier: MULT_WORD_VALUE[strCapture(m, 'multWord')] === 3 ? 3 : 2,
    }),
  ),
  pat(
    'rank_accuracy_bonus',
    'you gain a {sign:sign} {amount:int} accuracy {label:bonus|penalty} with the strike',
    (m) => ({
      kind: 'rank_accuracy_bonus',
      value: signedModifier(m, 'sign', 'amount'),
    }),
    { priorityGroup: 'accuracy_bonus_strike', priority: 0 },
  ),
  pat(
    'rank_accuracy_bonus_increases_to',
    'the accuracy bonus increases to {sign:sign} {amount:int}',
    (m) => ({
      kind: 'rank_accuracy_bonus',
      value: signedModifier(m, 'sign', 'amount'),
      replace: true,
    }),
  ),
  pat(
    'rank_conditional_multiplier_upgrade',
    'if the strike would deal double damage , it deals triple damage instead',
    () => ({
      kind: 'rank_conditional_multiplier_upgrade',
      multiplier: 3,
    }),
  ),
];
