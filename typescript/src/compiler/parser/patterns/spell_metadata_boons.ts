/**
 * Spell casting metadata, environmental prerequisites, Universal mystic sphere
 * targeting, Non-Sphere spell scaling, ally boon, and cantrip patterns (Layer 3, pure).
 * Combined into a single validated registry in `parser/clause_patterns.ts`.
 */

import type { Token } from '@src/compiler/lexer';
import type { PatternDef } from '@src/compiler/pattern_dsl';
import {
  effectCapture,
  optStrCapture,
  parseDiceToken,
  pat,
  strCapture,
  toAreaSizeCode,
  toRangeBandCode,
  type ParsedClauseItem,
} from '@src/compiler/parser/patterns/shared';
import { DicePool } from '@src/core_mechanics/dice_pool';

function formatRestTokens(raw: string | readonly Token[] | undefined): string {
  if (typeof raw === 'string') {
    return raw;
  }
  if (!raw || raw.length === 0) {
    return '';
  }
  return raw
    .map((t) => t.value)
    .join(' ')
    .trim();
}

/** Spell casting metadata, Universal, Non-Sphere, ally boon, and cantrip pattern definitions. */
export const SPELL_METADATA_BOON_PATTERNS: readonly PatternDef<ParsedClauseItem>[] = [
  // --- Casting metadata & prerequisites ---
  pat('spell_meta_no_somatic', 'this spell has no somatic components', () => ({
    kind: 'casting_meta',
    noSomatic: true,
  })),
  pat(
    'spell_meta_free_hand',
    'you must have a free hand to cast [orSustain: or sustain] this spell',
    () => ({
      kind: 'casting_meta',
      freeHandRequired: true,
    }),
  ),
  pat(
    'spell_meta_shadowed',
    'you must be shadowed to cast [orSustain: or sustain] this spell',
    () => ({
      kind: 'casting_meta',
      shadowedRequired: true,
    }),
  ),
  {
    id: 'spell_meta_must_be_within',
    slots: [
      {
        kind: 'optional',
        capture: 'hasCost',
        slots: [
          { kind: 'literal', text: 'cost' },
          { kind: 'literal', text: ':' },
        ],
      },
      { kind: 'literal', text: 'you' },
      { kind: 'literal', text: 'must' },
      { kind: 'literal', text: 'be' },
      { kind: 'literal', text: 'within' },
      { kind: 'rest', capture: 'prereq' },
    ],
    build: (m) => ({
      kind: 'casting_meta',
      environmentalPrereq: `must be within ${formatRestTokens(m.captures.prereq)}`,
    }),
  },
  {
    id: 'spell_meta_must_be_touching',
    slots: [
      {
        kind: 'optional',
        capture: 'hasCost',
        slots: [
          { kind: 'literal', text: 'cost' },
          { kind: 'literal', text: ':' },
        ],
      },
      { kind: 'literal', text: 'you' },
      { kind: 'literal', text: 'must' },
      { kind: 'literal', text: 'be' },
      { kind: 'literal', text: 'touching' },
      { kind: 'rest', capture: 'prereq' },
    ],
    build: (m) => ({
      kind: 'casting_meta',
      environmentalPrereq: `must be touching ${formatRestTokens(m.captures.prereq)}`,
    }),
  },
  pat(
    'spell_meta_targets_must_be_within',
    'both targets must be within {range:rangeBand} range of each other',
    (m) => ({
      kind: 'casting_meta',
      environmentalPrereq: `both targets must be within ${strCapture(m, 'range')} range of each other`,
    }),
  ),

  // --- Universal Mystic Spheres targeting & generic defense sentences ---
  pat(
    'universal_attack_something_range',
    'make an attack [hasAcc: with a {accSign:sign} {accAmount:int} accuracy {accLabel:bonus|penalty}] against something within {range:rangeBand} range',
    (m) => {
      const sign = optStrCapture(m, 'accSign');
      const amt = optStrCapture(m, 'accAmount');
      const accuracyModifier =
        sign && amt
          ? sign === '-'
            ? -Number.parseInt(amt, 10)
            : Number.parseInt(amt, 10)
          : undefined;
      return {
        kind: 'attack_single',
        defenses: ['armor_defense'],
        range: toRangeBandCode(strCapture(m, 'range')),
        ...(accuracyModifier !== undefined ? { accuracyModifier } : {}),
      };
    },
    { priorityGroup: 'attack_vs', priority: 2 },
  ),
  pat(
    'universal_attack_vs_reflex_and_other_area',
    'make an attack vs . reflex and {count:int} other defense against everything in a {size:areaSize} {shape:areaShape} [fromYou: from you]',
    (m) => ({
      kind: 'attack_area',
      defenses: ['reflex'],
      shape: strCapture(m, 'shape') as 'burst' | 'cone' | 'line' | 'radius',
      size: toAreaSizeCode(strCapture(m, 'size')),
      selector: 'everything',
      ...(m.flags.fromYou ? { from: 'you' as const } : {}),
    }),
    { priorityGroup: 'attack_vs', priority: 8 },
  ),
  pat(
    'universal_sphere_choice_note',
    'the valid targets for this spell , and the defense you attack , depend on the mystic sphere you learn this spell with',
    () => ({
      kind: 'generic_sphere_choice',
    }),
  ),
  pat(
    'universal_sphere_choice_note_extra',
    'the valid targets for this spell , and the extra defense you attack , depend on the mystic sphere you learn this spell with',
    () => ({
      kind: 'generic_sphere_choice',
    }),
  ),

  // --- Non-Sphere rank 8/9 damage scaling (`6d6 damage plus 1d6 per power`) ---
  pat(
    'damage_dice_plus_per_single_power',
    '{dice:dice} damage plus {perDie:dice} per power [doubleExtra: , and any extra damage is doubled]',
    (m) => ({
      kind: 'damage_formula',
      formula: {
        dice: parseDiceToken(strCapture(m, 'dice')),
        powerPerDie: {
          die: parseDiceToken(strCapture(m, 'perDie')),
          powerPer: 1,
        },
        ...(m.flags.doubleExtra ? { doubleExtraDamage: true } : {}),
      },
    }),
    { priorityGroup: 'damage_per_power', priority: 8 },
  ),
  pat(
    'damage_dice_only_double_extra',
    '{dice:dice} damage , and any extra damage is doubled',
    (m) => ({
      kind: 'damage_formula',
      formula: {
        dice: parseDiceToken(strCapture(m, 'dice')),
        doubleExtraDamage: true,
      },
    }),
    { priorityGroup: 'damage_per_power', priority: 4 },
  ),

  // --- Generic `something` single-target spell attack (Spark) & power-only damage ---
  pat(
    'attack_vs_something_range',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against something within {range:rangeBand} range',
    (m) => {
      const def1 = strCapture(m, 'def1');
      const def2 = optStrCapture(m, 'def2');
      const map: Record<string, 'armor_defense' | 'brawn' | 'fortitude' | 'reflex' | 'mental'> = {
        armor: 'armor_defense',
        brawn: 'brawn',
        fortitude: 'fortitude',
        reflex: 'reflex',
        mental: 'mental',
      };
      return {
        kind: 'attack_single',
        defenses: def2 ? [map[def1], map[def2]] : [map[def1]],
        range: toRangeBandCode(strCapture(m, 'range')),
      };
    },
    { priorityGroup: 'attack_vs', priority: 9 },
  ),
  pat('target_takes_damage_equal_to_power', 'the target takes damage equal to your power', () => ({
    kind: 'damage_formula',
    formula: {
      dice: DicePool.empty(),
      powerFactor: 1,
    },
  })),

  // --- Ally boons (`True Strike`, `Empowered True Strike`, `Fortifying Boon`) ---
  pat(
    'boon_choose_count_allies_range',
    'choose {count:int} {allyWord:ally|allies} within {range:rangeBand} range',
    () => ({
      kind: 'ally_boon_target',
      targetScope: 'ally',
    }),
  ),
  pat(
    'boon_target_becomes_briefly_effect',
    '{subj:the|each} target becomes briefly {e1:effect}',
    (m) => ({
      kind: 'ally_boon_target',
      targetScope: 'ally',
      effects: [effectCapture(m, 'e1')],
      duration: 'brief',
    }),
    { priorityGroup: 'brief_effect_target', priority: 5 },
  ),
  pat(
    'boon_each_target_is_briefly_effect',
    'each target is briefly {e1:effect}',
    (m) => ({
      kind: 'ally_boon_target',
      targetScope: 'ally',
      effects: [effectCapture(m, 'e1')],
      duration: 'brief',
    }),
    { priorityGroup: 'brief_effect_target', priority: 5 },
  ),
  pat(
    'boon_target_becomes_briefly_effect_pair',
    '{subj:the|each} target {verb:becomes|is} briefly {e1:effect} and {e2:effect}',
    (m) => ({
      kind: 'ally_boon_target',
      targetScope: 'ally',
      effects: [effectCapture(m, 'e1'), effectCapture(m, 'e2')],
      duration: 'brief',
    }),
    { priorityGroup: 'brief_effect_target', priority: 12 },
  ),

  // --- Spell sustain dual buff (`Rocky Carapace`) ---
  pat(
    'sustain_self_buff_pair',
    'whenever you cast or sustain this spell , you are briefly {e1:effect} and {e2:effect}',
    (m) => ({
      kind: 'sustain_self_effect',
      effects: [effectCapture(m, 'e1'), effectCapture(m, 'e2')],
    }),
    { priorityGroup: 'sustain_self_buff', priority: 10 },
  ),
];
