/**
 * Maneuver sustain stances, healing, cleanse, and ally boon patterns (Layer 3, pure).
 * Combined into a single validated registry in `parser/clause_patterns.ts`.
 */

import type { PatternDef } from '@src/compiler/pattern_dsl';
import {
  effectCapture,
  intCapture,
  parseDiceToken,
  pat,
  strCapture,
  type ParsedClauseItem,
} from '@src/compiler/parser/patterns/shared';

/** Sustain stance, healing, cleanse, and ally boon clause patterns. */
export const MANEUVER_SUPPORT_PATTERNS: readonly PatternDef<ParsedClauseItem>[] = [
  // --- Sustain stances (`Whenever you use or sustain this maneuver, ...`) ---
  pat(
    'sustain_stance_single_effect',
    'whenever you use or sustain this maneuver , you {verb:are|become} briefly {e1:effect}',
    (m) => ({
      kind: 'sustain_self_effect',
      effects: [effectCapture(m, 'e1')],
    }),
    { priorityGroup: 'sustain_stance', priority: 5 },
  ),
  pat(
    'sustain_stance_pair_effects',
    'whenever you use or sustain this maneuver , you {verb:are|become} briefly {e1:effect} and {e2:effect}',
    (m) => ({
      kind: 'sustain_self_effect',
      effects: [effectCapture(m, 'e1'), effectCapture(m, 'e2')],
    }),
    { priorityGroup: 'sustain_stance', priority: 10 },
  ),
  pat(
    'sustain_stance_triple_effects',
    'whenever you use or sustain this maneuver , you {verb:are|become} briefly {e1:effect} , {e2:effect} , and {e3:effect}',
    (m) => ({
      kind: 'sustain_self_effect',
      effects: [effectCapture(m, 'e1'), effectCapture(m, 'e2'), effectCapture(m, 'e3')],
    }),
    { priorityGroup: 'sustain_stance', priority: 12 },
  ),
  pat(
    'sustain_stance_extra_strike_damage',
    'whenever you use or sustain this maneuver , you briefly are {e1:effect} and deal {dice:dice} extra damage with strikes',
    (m) => ({
      kind: 'sustain_self_effect',
      effects: [effectCapture(m, 'e1')],
      extraStrikeDice: parseDiceToken(strCapture(m, 'dice')),
    }),
    { priorityGroup: 'sustain_stance', priority: 12 },
  ),
  pat(
    'sustain_stance_effect_and_half_damage',
    'whenever you use or sustain this maneuver , you briefly are {e1:effect} and take half damage from all sources',
    (m) => ({
      kind: 'sustain_self_effect',
      effects: [effectCapture(m, 'e1'), 'resistant'],
      halfDamageAllSources: true,
    }),
    { priorityGroup: 'sustain_stance', priority: 12 },
  ),
  pat(
    'sustain_stance_resistant_all',
    'whenever you use or sustain this maneuver , you are briefly resistant to all damage',
    () => ({
      kind: 'sustain_self_effect',
      effects: ['resistant'],
    }),
    { priorityGroup: 'sustain_stance', priority: 11 },
  ),
  pat(
    'sustain_stance_half_damage_all',
    'whenever you use or sustain this maneuver , you briefly take half damage from all sources',
    () => ({
      kind: 'sustain_self_effect',
      effects: ['resistant'],
      halfDamageAllSources: true,
    }),
    { priorityGroup: 'sustain_stance', priority: 11 },
  ),
  pat(
    'sustain_stance_speed_and_effect',
    'whenever you use or sustain this maneuver , you briefly gain a + {amount:int} foot bonus to your speed and are {e1:effect}',
    (m) => ({
      kind: 'sustain_self_effect',
      effects: [effectCapture(m, 'e1')],
      speedBonus: intCapture(m, 'amount'),
    }),
    { priorityGroup: 'sustain_stance', priority: 12 },
  ),
  pat(
    'sustain_stance_cond_no_attack',
    'whenever you use or sustain this maneuver , if you did not attack during your last turn , you are briefly {e1:effect} and {e2:effect}',
    (m) => ({
      kind: 'sustain_self_effect',
      effects: [effectCapture(m, 'e1'), effectCapture(m, 'e2')],
    }),
    { priorityGroup: 'sustain_stance', priority: 15 },
  ),
  pat(
    'sustain_stance_cond_dealt_and_took_effects',
    'whenever you use or sustain this maneuver , if you both dealt damage to another creature and took damage from another creature since the start of your last turn , you are briefly {e1:effect} and {e2:effect}',
    (m) => ({
      kind: 'sustain_self_effect',
      effects: [effectCapture(m, 'e1'), effectCapture(m, 'e2')],
    }),
    { priorityGroup: 'sustain_stance', priority: 16 },
  ),
  pat(
    'sustain_stance_cond_dealt_and_took_half_damage',
    'whenever you use or sustain this maneuver , if you both dealt damage to another creature and took damage from another creature since the start of your last turn , you briefly are {e1:effect} and take half damage from all sources',
    (m) => ({
      kind: 'sustain_self_effect',
      effects: [effectCapture(m, 'e1'), 'resistant'],
      halfDamageAllSources: true,
    }),
    { priorityGroup: 'sustain_stance', priority: 16 },
  ),
  // Conditional follow-up notes inside Tranquil Kata, Maintain Focus, Maintain Edge.
  pat(
    'sustain_tranquil_stationary_note',
    'if your location did not change since the start of your turn , you are also briefly {e1:effect} , and your available movement is reduced to 0',
    () => ({
      kind: 'clause_annotation',
      tag: 'sustain_followup_note',
    }),
  ),
  pat(
    'sustain_next_turn_hit_note',
    'during your next turn , if you hit with a strike , you become briefly {e1:effect} again',
    () => ({
      kind: 'clause_annotation',
      tag: 'sustain_followup_note',
    }),
  ),
  pat(
    'sustain_next_turn_crit_note',
    'during your next turn , if you get a critical hit with a strike , you become briefly {e1:effect} again',
    () => ({
      kind: 'clause_annotation',
      tag: 'sustain_followup_note',
    }),
  ),

  // --- Healing clauses (`Encouraging Battlecry`/`+`, `Invigoration`/`Greater`, `Revitalizing Blow`/`+`) ---
  pat(
    'heal_self_and_allies_dice_plus_power',
    'you and each ally in a {size:areaSize} radius from you each regain hit points equal to {dice:dice} + your power',
    (m) => ({
      kind: 'heal_clause',
      targetScope: 'self_and_allies',
      dice: parseDiceToken(strCapture(m, 'dice')),
      powerMultiplier: 1,
    }),
    { priorityGroup: 'heal_area', priority: 10 },
  ),
  pat(
    'heal_self_and_allies_per_power',
    'you and each ally in a {size:areaSize} radius from you each regain hit points equal to {dice:dice} per {perPower:int} power',
    (m) => ({
      kind: 'heal_clause',
      targetScope: 'self_and_allies',
      dice: parseDiceToken(strCapture(m, 'dice')),
      powerMultiplier: 1,
    }),
    { priorityGroup: 'heal_area', priority: 10 },
  ),
  pat(
    'heal_self_dice_only',
    'in addition , you regain {dice:dice} hit points',
    (m) => ({
      kind: 'heal_clause',
      targetScope: 'self',
      dice: parseDiceToken(strCapture(m, 'dice')),
      powerMultiplier: 0,
      self: true,
    }),
    { priorityGroup: 'heal_self', priority: 5 },
  ),
  pat(
    'heal_self_dice_plus_power',
    'in addition , you regain {dice:dice} hit points + power',
    (m) => ({
      kind: 'heal_clause',
      targetScope: 'self',
      dice: parseDiceToken(strCapture(m, 'dice')),
      powerMultiplier: 1,
      self: true,
    }),
    { priorityGroup: 'heal_self', priority: 10 },
  ),
  pat(
    'heal_self_dice_plus_per_power',
    'in addition , you regain {dice:dice} hit points plus {extra:dice} per {perPower:int} power',
    (m) => ({
      kind: 'heal_clause',
      targetScope: 'self',
      dice: parseDiceToken(strCapture(m, 'dice')),
      powerMultiplier: 1,
      self: true,
    }),
    { priorityGroup: 'heal_self', priority: 12 },
  ),

  // --- Cleanse clauses (`Rally the Troops`, `Cleanse`, `Cleansing Blow`, `Elite Cleanse`) ---
  pat('cleanse_self', '[hasYou: you] remove a condition affecting you', () => ({
    kind: 'cleanse_clause',
    count: 1,
    targetScope: 'self',
  })),
  // Models brief suppression of all active conditions conservatively as `removeConditions: 1`.
  pat(
    'cleanse_ignore_all_conditions_radius',
    'you and your allies within a {size:areaSize} radius from you can each briefly ignore any effects from all conditions each target is already affected by',
    () => ({
      kind: 'cleanse_clause',
      count: 1,
      targetScope: 'self_and_allies',
    }),
  ),
  // Elite Cleanse rolled conditional cleanse (includes `"on an 7 or higher"` prose typo tolerance).
  pat('elite_cleanse_roll_die', 'at the end of its turn , the creature rolls {dice:dice}', () => ({
    kind: 'clause_annotation',
    tag: 'elite_cleanse_roll',
  })),
  pat(
    'elite_cleanse_on_roll_or_higher',
    'on {art:a|an} {threshold:int} or higher , it can remove {count:int} condition',
    (m) => ({
      kind: 'cleanse_clause',
      count: intCapture(m, 'count'),
      isConditional: true,
      cleanseMode: 'roll_d10',
    }),
  ),
  pat(
    'elite_cleanse_on_roll_exact',
    'on {art:a|an} {threshold:int} , it can instead remove {count:int} different conditions',
    (m) => ({
      kind: 'cleanse_clause',
      count: intCapture(m, 'count'),
      isConditional: true,
      cleanseMode: 'roll_d10',
    }),
  ),

  // --- Ally boon clauses (`Empowering Roar`/`+`, `Watch Out`/`+`, `Stand Firm`/`+`, `Brace Yourself`/`Yourselves`, `Directing Shout`, `Battle Command`) ---
  pat(
    'boon_up_to_allies_radius_until_next',
    'up to {count:int} allies within a {size:areaSize} radius from you are {e1:effect} until your next turn',
    (m) => ({
      kind: 'ally_boon_target',
      targetScope: 'ally',
      effects: [effectCapture(m, 'e1')],
      duration: 'brief',
    }),
    { priorityGroup: 'ally_boon', priority: 10 },
  ),
  pat(
    'boon_allies_radius_until_next',
    'your allies within a {size:areaSize} radius from you are {e1:effect} until your next turn',
    (m) => ({
      kind: 'ally_boon_target',
      targetScope: 'ally',
      effects: [effectCapture(m, 'e1')],
      duration: 'brief',
    }),
    { priorityGroup: 'ally_boon', priority: 10 },
  ),
  pat(
    'boon_allies_radius_brief',
    'your allies within a {size:areaSize} radius from you are briefly {e1:effect}',
    (m) => ({
      kind: 'ally_boon_target',
      targetScope: 'ally',
      effects: [effectCapture(m, 'e1')],
      duration: 'brief',
    }),
    { priorityGroup: 'ally_boon', priority: 10 },
  ),
  pat(
    'boon_self_and_allies_radius_brief',
    'you and all allies within a {size:areaSize} radius are briefly {e1:effect}',
    (m) => ({
      kind: 'ally_boon_target',
      targetScope: 'self_and_allies',
      effects: [effectCapture(m, 'e1')],
      duration: 'brief',
    }),
    { priorityGroup: 'ally_boon', priority: 10 },
  ),
  pat(
    'boon_up_to_allies_range_brief',
    'up to {count:int} allies within {range:rangeBand} range are briefly {e1:effect}',
    (m) => ({
      kind: 'ally_boon_target',
      targetScope: 'ally',
      effects: [effectCapture(m, 'e1')],
      duration: 'brief',
    }),
    { priorityGroup: 'ally_boon', priority: 10 },
  ),
  pat(
    'boon_up_to_allies_range_until_next',
    'up to {count:int} allies within {range:rangeBand} range are {e1:effect} until your next turn',
    (m) => ({
      kind: 'ally_boon_target',
      targetScope: 'ally',
      effects: [effectCapture(m, 'e1')],
      duration: 'brief',
    }),
    { priorityGroup: 'ally_boon', priority: 10 },
  ),
  pat(
    'boon_single_ally_range_brief',
    '{count:int} ally within {range:rangeBand} range is briefly {e1:effect}',
    (m) => ({
      kind: 'ally_boon_target',
      targetScope: 'ally',
      effects: [effectCapture(m, 'e1')],
      duration: 'brief',
    }),
    { priorityGroup: 'ally_boon', priority: 10 },
  ),
  pat('boon_choose_ally_range', 'choose an ally within {range:rangeBand} range', () => ({
    kind: 'ally_boon_target',
    targetScope: 'ally',
  })),
  pat(
    'boon_until_next_effect_and_accuracy',
    'until your next turn , the target becomes {e1:effect} and gains a + {acc:int} accuracy bonus',
    (m) => ({
      kind: 'ally_boon_target',
      targetScope: 'ally',
      effects: [effectCapture(m, 'e1')],
      duration: 'brief',
    }),
  ),
];
