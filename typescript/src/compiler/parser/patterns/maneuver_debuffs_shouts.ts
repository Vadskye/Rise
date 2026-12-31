/**
 * Maneuver debuff, execute, generator, shout, DoT, and utility-strike clause
 * patterns (Layer 3, pure). Combined into a single validated registry in
 * `parser/clause_patterns.ts`.
 */

import type { PatternDef } from '@src/compiler/pattern_dsl';
import {
  effectCapture,
  intCapture,
  parseDiceToken,
  pat,
  signedModifier,
  strCapture,
  toRiseDefense,
  type ParsedClauseItem,
} from '@src/compiler/parser/patterns/shared';

type AnnotationTag = Extract<ParsedClauseItem, { readonly kind: 'clause_annotation' }>['tag'];

const note = (id: string, template: string, tag: AnnotationTag): PatternDef<ParsedClauseItem> =>
  pat(id, template, () => ({ kind: 'clause_annotation', tag }));

/** Debuff, execute, generator, shout, DoT, and utility-strike patterns. */
export const MANEUVER_DEBUFF_SHOUT_PATTERNS: readonly PatternDef<ParsedClauseItem>[] = [
  // --- Utility strikes: Rapid Quaff & Alchemical Admixture ---
  pat('rapid_quaff_drink_potion', 'in addition , you can drink a potion', () => ({
    kind: 'spatial_rider',
    rider: { kind: 'drink_potion_free_hand' },
  })),
  note(
    'free_hand_drink_potion',
    'you must still have a free hand that is not being used to make the strike to hold and drink the potion',
    'free_hand_note',
  ),
  note(
    'alchemical_admixture_throw',
    "in addition , you can throw a tanglefoot bag , vial of alchemist's fire , or similar small object at a target of the strike",
    'alchemical_throw_note',
  ),
  note(
    'free_hand_throw_object',
    'you must still have a free hand that is not being used to make the strike to throw the object',
    'free_hand_note',
  ),

  // --- Dirty Fighting: Feint, Fake Out+, Crush the Fallen+, Injection/+ ---
  pat(
    'attack_vs_adjacent_creature',
    'make an attack vs . {def1:defense} against a creature adjacent to you',
    (m) => ({
      kind: 'attack_single',
      defenses: [toRiseDefense(strCapture(m, 'def1'))],
      range: 'adjacent',
    }),
    { priorityGroup: 'attack_vs', priority: 12 },
  ),
  pat(
    'secondary_hit_extra_dice_per_power',
    "if your attack result hits the target's {def1:defense} defense , the strike deals {dice:dice} extra damage per {per:int} power",
    (m) => {
      const rawDice = strCapture(m, 'dice');
      const diceMatch = /^(\d+)d(\d+)$/i.exec(rawDice);
      const count = diceMatch ? Number.parseInt(diceMatch[1], 10) : 0;
      const dieSize = diceMatch ? Number.parseInt(diceMatch[2], 10) : 0;
      const powerDivisor = intCapture(m, 'per');
      if (count !== 1 || dieSize < 2 || powerDivisor < 1) {
        return {
          kind: 'secondary_hit_damage',
          defense: toRiseDefense(strCapture(m, 'def1')),
          extraDamagePowerFactor: 0.5,
        };
      }
      return {
        kind: 'secondary_hit_damage',
        defense: toRiseDefense(strCapture(m, 'def1')),
        extraDamagePowerPerDie: { dieSize, powerDivisor },
      };
    },
  ),
  note(
    'extra_damage_not_doubled_base',
    'this extra damage is not doubled by the base double damage of the strike',
    'not_doubled_note',
  ),
  pat(
    'conditional_target_state_multiplier',
    'if the target is {state:prone|injured} , the strike deals {multWord:multWord} damage',
    (m) => ({
      kind: 'conditional_multiplier',
      requires: strCapture(m, 'state') as 'prone' | 'injured',
      multiplier: strCapture(m, 'multWord') === 'triple' ? 3 : 2,
    }),
  ),
  pat(
    'injection_poison_acc_bonus',
    'you gain a {sign:sign} {amount:int} accuracy bonus with contact-based and injury-based poisons delivered with the strike',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'poison_accuracy_bonus',
      value: signedModifier(m, 'sign', 'amount'),
    }),
  ),

  // --- Ebb and Flow: followups, Begin the Hunt/+, Back Into the Fray, Guardbreaker/+, Aftershock/+, Full-Body Thrust/+ ---
  pat(
    'followup_missed_last_turn_acc',
    'you gain a {sign:sign} {amount:int} accuracy bonus with the strike against all creatures that you missed with a strike during your last turn',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'followup_accuracy_bonus',
      value: signedModifier(m, 'sign', 'amount'),
    }),
    { priorityGroup: 'accuracy_bonus_strike', priority: 10 },
  ),
  pat(
    'followup_damaged_last_turn_power',
    'the strike deals extra damage equal to your power against each target that you dealt damage to with a strike during your last turn',
    () => ({
      kind: 'extra_damage_conditional',
      requires: 'hit_last_turn',
      powerFactor: 1,
    }),
  ),
  pat(
    'followup_damaged_last_turn_dice',
    'the strike deals {dice:dice} damage plus {perDie:dice} per {per:int} power extra damage against each target that you dealt damage to with a strike during your last turn',
    (m) => {
      const dice = parseDiceToken(strCapture(m, 'dice'));
      const rawPerDie = strCapture(m, 'perDie');
      const perDieMatch = /^(\d+)d(\d+)$/i.exec(rawPerDie);
      const count = perDieMatch ? Number.parseInt(perDieMatch[1], 10) : 0;
      const dieSize = perDieMatch ? Number.parseInt(perDieMatch[2], 10) : 0;
      const powerDivisor = intCapture(m, 'per');
      return {
        kind: 'extra_damage_conditional',
        requires: 'hit_last_turn',
        dice,
        ...(count === 1 && dieSize >= 2 && powerDivisor >= 1
          ? { powerPerDie: { dieSize, powerDivisor } }
          : {}),
      };
    },
  ),
  pat(
    'hunt_gain_acc_against_one',
    'then , you gain a {sign:sign} {amount:int} accuracy bonus against 1 creature targeted by the strike',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'hunt_bonus_note',
      value: signedModifier(m, 'sign', 'amount'),
    }),
  ),
  note(
    'hunt_choose_target',
    'if the strike had multiple targets , you choose which target you gain the bonus against',
    'hunt_bonus_note',
  ),
  note(
    'hunt_stacks_up_to',
    'this accuracy bonus stacks with itself , up to a maximum of a + {max:int} bonus , but does not stack with the accuracy bonus from begin the hunt',
    'hunt_bonus_note',
  ),
  note(
    'hunt_duration',
    'it lasts until you finish a short rest or make an attack that does not include that creature as a target',
    'hunt_bonus_note',
  ),
  pat(
    'back_into_fray_conditional_double',
    'it deals double damage if you did not make any attacks during your last turn and regained hit points during your last turn',
    () => ({
      kind: 'conditional_multiplier',
      requires: 'no_attack_and_healed_last_turn',
      multiplier: 2,
    }),
  ),
  pat(
    'guardbreaker_choose_ally_strike',
    'choose an ally , then make a melee strike [hasMult: that deals {multWord:multWord} damage]',
    (m) => {
      const multWord = m.flags.hasMult ? strCapture(m, 'multWord') : undefined;
      return {
        kind: 'strike',
        isMelee: true,
        isDualStrike: false,
        strikeCount: 1,
        ...(multWord === 'double'
          ? { globalMultiplier: 2 }
          : multWord === 'triple'
            ? { globalMultiplier: 3 }
            : multWord === 'quadruple'
              ? { globalMultiplier: 4 }
              : {}),
      };
    },
  ),
  // Tolerates missing "the" typo in Ebb and Flow: Guardbreaker+ ("Until your next turn, target takes...").
  pat(
    'guardbreaker_armor_penalty',
    "until your next turn , [hasThe: the] target takes a {sign:sign} {amount:int} penalty to its armor defense against that ally's attacks",
    (m) => ({
      kind: 'clause_annotation',
      tag: 'target_defense_penalty',
      defense: 'armor_defense',
      value: signedModifier(m, 'sign', 'amount'),
    }),
  ),
  pat(
    'tag_team_followup_acc',
    'you get a {sign:sign} {amount:int} accuracy bonus with the strike if the target already took damage from 1 of your allies since your last turn',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'followup_accuracy_bonus',
      value: signedModifier(m, 'sign', 'amount'),
    }),
  ),
  pat(
    'aftershock_target_rumbles',
    "if your attack result hits the target's {def1:defense} defense , the target rumbles",
    (m) => ({
      kind: 'clause_annotation',
      tag: 'rumble_delayed_note',
      defense: toRiseDefense(strCapture(m, 'def1')),
    }),
  ),
  note(
    'rumbling_creature_half_power',
    'a rumbling creature takes {dice:dice} damage + half power at the end of its next turn',
    'rumble_delayed_note',
  ),
  note(
    'rumbling_creature_per_power',
    'a rumbling creature takes {dice:dice} damage plus {perDie:dice} per {per:int} power at the end of its next turn',
    'rumble_delayed_note',
  ),
  pat(
    'full_body_thrust_half_power',
    'make a melee strike with extra damage equal to {dice:dice} plus half your power',
    (m) => ({
      kind: 'strike',
      isMelee: true,
      isDualStrike: false,
      strikeCount: 1,
      extraDamageDice: parseDiceToken(strCapture(m, 'dice')),
      extraDamagePowerFactor: 0.5,
    }),
    { priorityGroup: 'make_strike', priority: 11 },
  ),
  pat(
    'full_body_thrust_per_power',
    'make a melee strike with {dice:dice} damage plus {perDie:dice} per {perPower:int} power extra damage',
    (m) => {
      const dice = parseDiceToken(strCapture(m, 'dice'));
      const rawPerDie = strCapture(m, 'perDie');
      const perDieMatch = /^(\d+)d(\d+)$/i.exec(rawPerDie);
      const count = perDieMatch ? Number.parseInt(perDieMatch[1], 10) : 0;
      const dieSize = perDieMatch ? Number.parseInt(perDieMatch[2], 10) : 0;
      const powerDivisor = intCapture(m, 'perPower');
      return {
        kind: 'strike',
        isMelee: true,
        isDualStrike: false,
        strikeCount: 1,
        extraDamageDice: dice,
        ...(count === 1 && dieSize >= 2 && powerDivisor >= 1
          ? { extraDamagePowerPerDie: { dieSize, powerDivisor } }
          : { extraDamagePowerFactor: 1 }),
      };
    },
    { priorityGroup: 'make_strike', priority: 11 },
  ),

  // --- Flurry of Blows: Building Storm/+, Cascading Crush/+, Avalanche of Blows ---
  pat(
    'building_storm_if_hit_last_turn',
    'if you hit with a strike during your last turn , you are briefly {effect:effect}',
    (m) => ({
      kind: 'self_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'brief',
      isThen: false,
    }),
  ),
  pat('building_storm_otherwise_effect', 'otherwise , you are briefly {effect:effect}', (m) => ({
    kind: 'self_effect',
    effect: effectCapture(m, 'effect'),
    duration: 'brief',
    isThen: false,
  })),
  pat(
    'building_storm_at_least_strikes',
    'if you hit with at least {count:int} strikes during your last turn , you are also briefly {effect:effect}',
    (m) => ({
      kind: 'self_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'brief',
      isThen: false,
    }),
  ),
  note(
    'cannot_use_heavy_weapon',
    'the {strikeWord:strike|strikes} cannot use a heavy weapon',
    'no_heavy_weapon_note',
  ),

  // --- Herald of War: Erupting Bonedrum tag ---
  note('this_is_auditory_effect', 'this is an auditory effect', 'auditory_effect_note'),

  // --- Rip and Tear: bleed/burn DoTs, Slash and Return, Tear Exposed Flesh ---
  pat(
    'rend_the_hide_bleed_strike_dmg',
    'if the target is not wearing metal body armor , it briefly bleeds for damage equal to the damage dealt by the strike',
    () => ({
      kind: 'dot_clause',
      effect: 'bleed',
      duration: 'brief',
      formula: { kind: 'strike_damage' },
      trigger: 'injury',
    }),
  ),
  pat(
    'target_brief_bleed_dice_power',
    'the target briefly bleeds for {dice:dice} + your power damage',
    (m) => ({
      kind: 'dot_clause',
      effect: 'bleed',
      duration: 'brief',
      formula: {
        kind: 'dice_plus_power',
        damage: { dice: parseDiceToken(strCapture(m, 'dice')), powerFactor: 1 },
      },
    }),
  ),
  pat(
    'target_condition_bleed_dice_power',
    'the target bleeds for damage equal to {dice:dice} + your power as a condition',
    (m) => ({
      kind: 'dot_clause',
      effect: 'bleed',
      duration: 'condition',
      formula: {
        kind: 'dice_plus_power',
        damage: { dice: parseDiceToken(strCapture(m, 'dice')), powerFactor: 1 },
      },
      trigger: 'injury',
    }),
  ),
  pat(
    'target_brief_burn_half_power',
    'the target briefly burns for damage equal to half your power',
    () => ({
      kind: 'dot_clause',
      effect: 'burn',
      duration: 'brief',
      formula: { kind: 'power_fraction', powerFactor: 0.5 },
    }),
  ),
  pat(
    'target_brief_burn_dice_power',
    'the target briefly burns for {dice:dice} damage + power',
    (m) => ({
      kind: 'dot_clause',
      effect: 'burn',
      duration: 'brief',
      formula: {
        kind: 'dice_plus_power',
        damage: { dice: parseDiceToken(strCapture(m, 'dice')), powerFactor: 1 },
      },
    }),
    { priorityGroup: 'burn_for_damage', priority: 15 },
  ),
  pat(
    'each_hit_brief_bleed_power',
    'each creature hit by the strike briefly bleeds for damage equal to [isHalf: half] your power',
    (m) => ({
      kind: 'dot_clause',
      effect: 'bleed',
      duration: 'brief',
      formula: { kind: 'power_fraction', powerFactor: m.flags.isHalf ? 0.5 : 1 },
    }),
  ),
  pat(
    'slash_and_return_split_acc',
    'you gain a {sign1:sign} {amt1:int} accuracy bonus with the first strike , and a {sign2:sign} {amt2:int} accuracy penalty with the second strike',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'split_strike_accuracy',
      value: signedModifier(m, 'sign1', 'amt1'),
    }),
  ),
];
