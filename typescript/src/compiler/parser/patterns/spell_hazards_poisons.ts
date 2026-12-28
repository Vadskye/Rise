/**
 * Repeating hazard attacks, next-turn repeats, escalation damage, delayed
 * formations (dust devil / tornado), and poison progression patterns
 * (Layer 3, pure).
 * Combined into a single validated registry in `parser/clause_patterns.ts`.
 */

import type { PatternDef } from '@src/compiler/pattern_dsl';
import {
  intCapture,
  parseDiceToken,
  pat,
  strCapture,
  type ParsedClauseItem,
} from '@src/compiler/parser/patterns/shared';

const OPEN_SPACE_FEET: Readonly<Record<string, number>> = {
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
};

function toOpenSpaceFeet(word: string): number {
  const mapped = OPEN_SPACE_FEET[word];
  if (mapped === undefined) {
    throw new Error(`Unknown open-space height keyword: "${word}".`);
  }
  return mapped;
}

/** Repeating hazard, delayed formation, and poison progression pattern definitions. */
export const SPELL_HAZARD_POISON_PATTERNS: readonly PatternDef<ParsedClauseItem>[] = [
  // --- Hazard pool creation (`Acid Pool`) ---
  pat(
    'hazard_create_acid_pool',
    'you create a pool of acid in a {size:areaSize} radius cylinder-shaped zone within {range:rangeBand} range',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'zone',
    }),
  ),

  // --- Repeating area attacks on cast and subsequent actions ---
  pat(
    'hazard_subsequent_actions_attack_everything',
    '[onCast: when you cast this spell , and] during each of your subsequent actions , make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against everything in the area',
    () => ({
      kind: 'hazard_repeat_spec',
      mode: 'cast_and_subsequent_actions',
    }),
    { priorityGroup: 'hazard_subsequent_attack', priority: 10 },
  ),
  pat(
    'hazard_subsequent_actions_attack_all_enemies',
    '[onCast: when you cast this spell , and] during each of your subsequent actions , make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against all enemies in the area',
    () => ({
      kind: 'hazard_repeat_spec',
      mode: 'cast_and_subsequent_actions',
    }),
    { priorityGroup: 'hazard_subsequent_attack', priority: 10 },
  ),
  pat(
    'hazard_subsequent_actions_attack_sharing_space',
    '[onCast: when you cast this spell , and] during each of your subsequent actions , make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against any creature sharing space with it',
    () => ({
      kind: 'hazard_repeat_spec',
      mode: 'cast_and_subsequent_actions',
    }),
    { priorityGroup: 'hazard_subsequent_attack', priority: 10 },
  ),
  pat(
    'hazard_subsequent_actions_damage_per_power',
    'during each of your subsequent actions , it takes {dice:dice} damage plus {perDie:dice} per {perPower:int} power as the earth grinds it into paste',
    (m) => ({
      kind: 'hazard_repeat_spec',
      mode: 'cast_and_subsequent_actions',
      repeatFormula: {
        dice: parseDiceToken(strCapture(m, 'dice')),
        powerPerDie: {
          die: parseDiceToken(strCapture(m, 'perDie')),
          powerPer: intCapture(m, 'perPower'),
        },
      },
    }),
  ),
  pat(
    'hazard_immediate_and_subsequent_damage_half_power',
    'it takes {dice:dice} damage + half power immediately and during each of your subsequent actions',
    (m) => ({
      kind: 'hazard_repeat_spec',
      mode: 'cast_and_subsequent_actions',
      repeatFormula: {
        dice: parseDiceToken(strCapture(m, 'dice')),
        powerFactor: 0.5,
      },
    }),
  ),

  // --- Next-turn repeats ---
  pat(
    'hazard_repeat_next_turn_same_area',
    'at the {timing:start|end} of your next turn , this effect repeats in the same area',
    () => ({
      kind: 'hazard_repeat_spec',
      mode: 'next_turn_repeat',
    }),
  ),
  pat(
    'hazard_repeat_next_turn_ice_crystal',
    'if you spent an ice crystal , this effect repeats in the same area at the {timing:start|end} of your next turn',
    () => ({
      kind: 'hazard_repeat_spec',
      mode: 'next_turn_repeat',
    }),
  ),

  // --- Escalation damage (Toxicology / poison spells) ---
  pat(
    'hazard_deals_composite_damage_each_escalation',
    'it deals {dice:dice} + {extraDice:dice} damage immediately and with each escalation',
    (m) => ({
      kind: 'hazard_repeat_spec',
      mode: 'each_escalation',
      repeatFormula: {
        dice: parseDiceToken(strCapture(m, 'dice')),
        extraDice: parseDiceToken(strCapture(m, 'extraDice')),
      },
    }),
    { priorityGroup: 'hazard_escalation_damage', priority: 10 },
  ),
  pat(
    'hazard_deals_damage_each_escalation',
    'it deals {dice:dice} damage immediately and with each escalation',
    (m) => ({
      kind: 'hazard_repeat_spec',
      mode: 'each_escalation',
      repeatFormula: {
        dice: parseDiceToken(strCapture(m, 'dice')),
      },
    }),
    { priorityGroup: 'hazard_escalation_damage', priority: 5 },
  ),

  // --- Delayed formations (`Call Dust Devil`, `Call Tornado`) ---
  pat(
    'hazard_delayed_form_choose_radius',
    'when you cast this spell , you choose a {size:areaSize} radius within {range:rangeBand} range',
    () => ({
      kind: 'hazard_repeat_spec',
      mode: 'delayed_form',
    }),
  ),
  pat('hazard_delayed_form_dust_devil_begins', 'a dust devil begins forming in that area', () => ({
    kind: 'hazard_repeat_spec',
    mode: 'delayed_form',
  })),
  pat('hazard_delayed_form_tornado_begins', 'a tornado begins forming in that area', () => ({
    kind: 'hazard_repeat_spec',
    mode: 'delayed_form',
  })),
  pat(
    'hazard_delayed_form_dust_devil_awareness_dv',
    'creatures can generally identify what area the dust devil will form in with a dv {dv:int} awareness check',
    (m) => ({
      kind: 'hazard_repeat_spec',
      mode: 'delayed_form',
      awarenessDv: intCapture(m, 'dv'),
    }),
  ),
  pat(
    'hazard_delayed_form_tornado_awareness_dv',
    'creatures can generally identify what area the tornado will form in with a dv {dv:int} awareness check',
    (m) => ({
      kind: 'hazard_repeat_spec',
      mode: 'delayed_form',
      awarenessDv: intCapture(m, 'dv'),
    }),
  ),
  pat(
    'hazard_delayed_form_dust_devil_reactive_attack',
    'at the start of your next turn , the dust devil forms in your chosen area , and you make a reactive attack vs . {def1:defense} [hasDef2: and {def2:defense}] against everything in the area',
    () => ({
      kind: 'hazard_repeat_spec',
      mode: 'delayed_form',
    }),
  ),
  pat(
    'hazard_delayed_form_tornado_reactive_attack',
    'at the start of your next turn , the tornado forms in your chosen area , and you make a reactive attack vs . {def1:defense} [hasDef2: and {def2:defense}] against everything in the area',
    () => ({
      kind: 'hazard_repeat_spec',
      mode: 'delayed_form',
    }),
  ),
  pat(
    'hazard_delayed_form_open_space_required',
    'if there is not at least {height:thirty|forty|fifty|sixty} feet of open space above your chosen area , this spell fails with no effect',
    (m) => ({
      kind: 'hazard_repeat_spec',
      mode: 'delayed_form',
      openSpaceRequiredFt: toOpenSpaceFeet(strCapture(m, 'height')),
    }),
  ),

  // --- Poison accuracy, prerequisites, stage progression & success removal ---
  pat(
    'poison_accuracy_from_spell',
    "the poison's accuracy is equal to your accuracy with this spell",
    () => ({
      kind: 'poison_spec',
      accuracyFromSpell: true,
    }),
  ),
  pat(
    'poison_requires_already_poisoned',
    'if the target is not currently poisoned , this ability has no effect',
    () => ({
      kind: 'poison_spec',
      requiresAlreadyPoisoned: true,
    }),
  ),
  pat('poison_choose_affecting_target', 'choose a poison affecting the target', () => ({
    kind: 'poison_spec',
    requiresAlreadyPoisoned: true,
  })),
  pat(
    'poison_progresses_by_n_stages',
    'the poison immediately progresses by {stages:int} {unit:stage|stages} against the target [hasNote: , which can have varying effects depending on the poison]',
    (m) => ({
      kind: 'poison_spec',
      progressStages: intCapture(m, 'stages'),
    }),
  ),
  pat('poison_progresses_additional_stage', 'the poison progresses by an additional stage', () => ({
    kind: 'poison_spec',
    progressStages: 1,
  })),
  pat(
    'poison_removes_n_successes',
    'in addition , the target removes {count:int} of its successes to remove the poison , if any',
    (m) => ({
      kind: 'poison_spec',
      removeSuccesses: intCapture(m, 'count'),
    }),
  ),
];
