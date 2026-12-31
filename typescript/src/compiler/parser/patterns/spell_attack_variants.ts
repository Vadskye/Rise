/**
 * Spell attack header variants (size/grounded/target-count qualifiers),
 * mundane-strike/Sweeping/weapon-tag/reroll/free-hand follow-up attacks,
 * variable and conditional accuracy bonuses, and critical-hit/injury riders
 * (Layer 3, pure).
 * Combined into a single validated registry in `parser/clause_patterns.ts`.
 */

import type { PatternDef } from '@src/compiler/pattern_dsl';
import {
  defenseList,
  effectCapture,
  intCapture,
  optStrCapture,
  optionalAccMod,
  pat,
  signedModifier,
  strCapture,
  toAreaSizeCode,
  toRangeBandCode,
  type ParsedClauseItem,
} from '@src/compiler/parser/patterns/shared';

function asAreaShape(raw: string): 'burst' | 'cone' | 'line' | 'radius' {
  return raw as 'burst' | 'cone' | 'line' | 'radius';
}

/** Spell attack variant, mundane strike, accuracy bonus, and crit/injury rider patterns. */
export const SPELL_ATTACK_VARIANT_PATTERNS: readonly PatternDef<ParsedClauseItem>[] = [
  // --- 1. Size / grounded / target-count / qualifier attack headers ---
  pat(
    'spell_atk_count_size_creatures_range',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] [hasAcc: with a {accSign:sign} {accAmount:int} accuracy {accLabel:bonus|penalty}] against [upTo: up to] {count:int} {size:areaSize} or smaller [isGrounded: grounded] {noun:creature|creatures} within {range:rangeBand} range',
    (m) => {
      const accuracyModifier = optionalAccMod(m);
      return {
        kind: 'attack_single',
        defenses: defenseList(m),
        range: toRangeBandCode(strCapture(m, 'range')),
        ...(accuracyModifier !== undefined ? { accuracyModifier } : {}),
      };
    },
    { priorityGroup: 'attack_vs', priority: 15 },
  ),
  pat(
    'spell_atk_count_size_object_range',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] [hasAcc: with a {accSign:sign} {accAmount:int} accuracy {accLabel:bonus|penalty}] against [upTo: up to] {count:int} {size:areaSize} or smaller [isMagical: magical] {noun:object|objects} within {range:rangeBand} range',
    (m) => {
      const accuracyModifier = optionalAccMod(m);
      return {
        kind: 'attack_single',
        defenses: defenseList(m),
        range: toRangeBandCode(strCapture(m, 'range')),
        ...(accuracyModifier !== undefined ? { accuracyModifier } : {}),
      };
    },
    { priorityGroup: 'attack_vs', priority: 15 },
  ),
  pat(
    'spell_atk_count_grounded_creatures_range',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] [hasAcc: with a {accSign:sign} {accAmount:int} accuracy {accLabel:bonus|penalty}] against [upTo: up to] {count:int} grounded {noun:creature|creatures} within {range:rangeBand} range',
    (m) => {
      const accuracyModifier = optionalAccMod(m);
      return {
        kind: 'attack_single',
        defenses: defenseList(m),
        range: toRangeBandCode(strCapture(m, 'range')),
        ...(accuracyModifier !== undefined ? { accuracyModifier } : {}),
      };
    },
    { priorityGroup: 'attack_vs', priority: 15 },
  ),
  pat(
    'spell_atk_article_grounded_creature_or_object',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against a grounded creature or object within {range:rangeBand} range',
    (m) => ({
      kind: 'attack_single',
      defenses: defenseList(m),
      range: toRangeBandCode(strCapture(m, 'range')),
    }),
    { priorityGroup: 'attack_vs', priority: 15 },
  ),
  pat(
    'spell_atk_count_creature_touch_acc',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] with a {accSign:sign} {accAmount:int} accuracy {accLabel:bonus|penalty} against {count:int} creature you touch',
    (m) => ({
      kind: 'attack_single',
      defenses: defenseList(m),
      range: 'adjacent',
      accuracyModifier: signedModifier(m, 'accSign', 'accAmount'),
    }),
    { priorityGroup: 'attack_vs', priority: 15 },
  ),
  pat(
    'spell_atk_count_shadowed_creature_adjacent',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against {count:int} shadowed creature adjacent to you',
    (m) => ({
      kind: 'attack_single',
      defenses: defenseList(m),
      range: 'adjacent',
    }),
    { priorityGroup: 'attack_vs', priority: 15 },
  ),
  pat(
    'spell_atk_everything_in_area_grounded',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against everything in the area that is grounded',
    (m) => ({
      kind: 'attack_area',
      defenses: defenseList(m),
      shape: 'radius',
      size: 'small',
      selector: 'everything',
      groundedSameSurface: true,
    }),
    { priorityGroup: 'attack_vs', priority: 15 },
  ),
  pat(
    'spell_atk_all_qual_in_area',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against all [hasSize: {size:areaSize} or smaller] [hasQual: {qual:grounded|shadowed}] {target:enemies|creatures} in the area',
    (m) => ({
      kind: 'attack_area',
      defenses: defenseList(m),
      shape: 'radius',
      size: 'small',
      selector: strCapture(m, 'target') === 'enemies' ? 'enemies' : 'everything',
      ...(optStrCapture(m, 'qual') === 'grounded' ? { groundedSameSurface: true } : {}),
    }),
    { priorityGroup: 'attack_vs', priority: 15 },
  ),
  pat(
    'spell_atk_size_or_smaller_area_range',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against {scope:all|each|everything} [thatIs: that is] {size:areaSize} or smaller [isGrounded: grounded] [target: {targetNoun:enemies|enemy|creatures|creature}] {prep1:in|within} a {areaSize:areaSize} {shape:areaShape} {prep2:in|within} {range:rangeBand} range',
    (m) => {
      const targetNoun = optStrCapture(m, 'targetNoun');
      const selector =
        targetNoun === 'enemies' || targetNoun === 'enemy' ? 'enemies' : 'everything';
      return {
        kind: 'attack_area',
        defenses: defenseList(m),
        shape: asAreaShape(strCapture(m, 'shape')),
        size: toAreaSizeCode(strCapture(m, 'areaSize')),
        range: toRangeBandCode(strCapture(m, 'range')),
        selector,
        ...(m.flags.isGrounded ? { groundedSameSurface: true } : {}),
      };
    },
    { priorityGroup: 'attack_vs', priority: 15 },
  ),
  pat(
    'spell_atk_each_grounded_area_range',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against {scope:all|each} grounded {targetNoun:enemies|enemy|creatures|creature} in a {areaSize:areaSize} {shape:areaShape} within {range:rangeBand} range',
    (m) => {
      const targetNoun = strCapture(m, 'targetNoun');
      const selector =
        targetNoun === 'enemies' || targetNoun === 'enemy' ? 'enemies' : 'everything';
      return {
        kind: 'attack_area',
        defenses: defenseList(m),
        shape: asAreaShape(strCapture(m, 'shape')),
        size: toAreaSizeCode(strCapture(m, 'areaSize')),
        range: toRangeBandCode(strCapture(m, 'range')),
        selector,
        groundedSameSurface: true,
      };
    },
    { priorityGroup: 'attack_vs', priority: 15 },
  ),
  pat(
    'spell_atk_everything_area_in_range',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] [hasAcc: with a {accSign:sign} {accAmount:int} accuracy {accLabel:bonus|penalty}] against everything within a {areaSize:areaSize} {shape:areaShape} in {range:rangeBand} range',
    (m) => ({
      kind: 'attack_area',
      defenses: defenseList(m),
      shape: asAreaShape(strCapture(m, 'shape')),
      size: toAreaSizeCode(strCapture(m, 'areaSize')),
      range: toRangeBandCode(strCapture(m, 'range')),
      selector: 'everything',
    }),
    { priorityGroup: 'attack_vs', priority: 14 },
  ),
  pat(
    'spell_atk_anything_adjacent_acc',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] [hasAcc: with a {accSign:sign} {accAmount:int} accuracy {accLabel:bonus|penalty}] against anything adjacent to you',
    (m) => {
      const accuracyModifier = optionalAccMod(m);
      return {
        kind: 'attack_single',
        defenses: defenseList(m),
        range: 'adjacent',
        ...(accuracyModifier !== undefined ? { accuracyModifier } : {}),
      };
    },
    { priorityGroup: 'attack_vs', priority: 14 },
  ),
  pat(
    'spell_atk_everything_area_acc',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] with a {accSign:sign} {accAmount:int} accuracy {accLabel:bonus|penalty} against everything in the area',
    (m) => ({
      kind: 'attack_area',
      defenses: defenseList(m),
      shape: 'radius',
      size: 'small',
      selector: 'everything',
    }),
    { priorityGroup: 'attack_vs', priority: 14 },
  ),
  pat(
    'spell_atk_cast_and_subsequent_each_creature_area',
    'when you cast this spell , and at the end of each of your subsequent turns , make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against each creature in the area',
    (m) => ({
      kind: 'attack_area',
      defenses: defenseList(m),
      shape: 'radius',
      size: 'small',
      selector: 'everything',
    }),
    { priorityGroup: 'attack_vs', priority: 15 },
  ),
  pat(
    'spell_atk_end_next_turn_everything_area',
    'at the end of your next turn , make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against everything in the area',
    (m) => ({
      kind: 'attack_area',
      defenses: defenseList(m),
      shape: 'radius',
      size: 'small',
      selector: 'everything',
    }),
    { priorityGroup: 'attack_vs', priority: 15 },
  ),
  pat(
    'spell_atk_immediately_everything_area',
    'you immediately make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against everything in the area',
    (m) => ({
      kind: 'attack_area',
      defenses: defenseList(m),
      shape: 'radius',
      size: 'small',
      selector: 'everything',
    }),
    { priorityGroup: 'attack_vs', priority: 15 },
  ),
  pat(
    'spell_atk_if_you_do_hit_by_strike',
    'if you do , make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against each creature hit by the strike',
    (m) => ({
      kind: 'attack_single',
      defenses: defenseList(m),
      range: 'adjacent',
    }),
    { priorityGroup: 'attack_vs', priority: 15 },
  ),
  pat(
    'spell_atk_if_you_do_adjacent_on_arrive',
    'if you do , make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against each enemy adjacent to you when you arrive',
    (m) => ({
      kind: 'attack_area',
      defenses: defenseList(m),
      shape: 'radius',
      size: 'tiny',
      selector: 'enemies',
      from: 'you',
    }),
    { priorityGroup: 'attack_vs', priority: 15 },
  ),
  pat(
    'spell_atk_when_you_do_that_creature',
    'when you do , make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against that creature',
    (m) => ({
      kind: 'attack_single',
      defenses: defenseList(m),
      range: 'adjacent',
    }),
    { priorityGroup: 'attack_vs', priority: 15 },
  ),

  // --- 2. Mundane strike / Sweeping (N) / weapon tags / reroll / free-hand follow-ups ---
  pat(
    'spell_mundane_strike_action',
    '[minor: as a minor action , you can] [then: then , you can] make [art: a] [hasCount: {count:int}] mundane {noun:strike|strikes}',
    (m) => ({
      kind: 'strike',
      isMelee: false,
      isDualStrike: false,
      strikeCount: optStrCapture(m, 'count') ? intCapture(m, 'count') : 1,
    }),
    { priorityGroup: 'make_strike', priority: 12 },
  ),
  pat(
    'spell_sweeping_weapon_tag',
    'the strike gains the [hasLong: long and] sweeping ( {count:int} ) weapon {tagWord:tag|tags} [extra: , allowing you to hit up to {maxExtra:int} additional targets]',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'sweeping_bonus',
      value: intCapture(m, 'count'),
    }),
  ),
  pat(
    'spell_sweeping_functions_as',
    'this functions as if your attacks had the sweeping ( {count:int} ) tag',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'sweeping_bonus',
      value: intCapture(m, 'count'),
    }),
  ),
  pat(
    'spell_sweeping_instead_of',
    'if you do , your attacks have sweeping ( {count:int} ) instead of sweeping ( {prev:int} )',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'sweeping_bonus',
      value: intCapture(m, 'count'),
    }),
  ),
  pat(
    'spell_melee_strikes_gain_long_tag',
    'your melee strikes gain the [hasAir: air tag and the] long weapon tag [extra: , allowing you to attack targets up to {reachFt:int} feet away from you]',
    (m) => ({
      kind: 'weapon_tag_grant',
      tags: m.flags.hasAir ? ['Air', 'Long'] : ['Long'],
    }),
  ),
  pat(
    'spell_target_empowered_long_tag',
    'until your next turn , the target is {effect:effect} and all of its melee strikes gain the long weapon tag',
    (m) => ({
      kind: 'target_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'brief',
    }),
  ),
  pat(
    'spell_reroll_attack_keep_highest',
    'you can reroll the attack roll [forStrike: for the strike] up to {count:int} {unit:time|times} , keeping the highest result',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'modifier_rule',
    }),
  ),
  pat(
    'spell_touch_creature_free_hand_next_turn',
    'during your next turn , you can spend a standard action to touch a creature with a free hand',
    () => ({
      kind: 'clause_annotation',
      tag: 'free_hand_note',
    }),
  ),

  // --- 3. Variable & conditional accuracy bonuses ---
  pat(
    'spell_melee_strike_acc_equal_ice_crystals',
    'make a melee strike with an accuracy bonus equal to the number of ice crystals you have',
    () => ({
      kind: 'strike',
      isMelee: true,
      isDualStrike: false,
      strikeCount: 1,
    }),
    { priorityGroup: 'make_strike', priority: 14 },
  ),
  pat(
    'spell_acc_bonus_equal_kinetic_charges',
    'you gain an accuracy bonus with this attack equal to the number of kinetic charges you built up [hasCap: , to a maximum of {sign:sign} {cap:int}]',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'conditional_accuracy_bonus',
      ...(optStrCapture(m, 'cap') ? { accuracyModifier: intCapture(m, 'cap') } : {}),
    }),
  ),
  pat(
    'spell_acc_bonus_vs_shadowed_creature',
    'you gain a {sign:sign} {amount:int} accuracy bonus with {det:the|this} attack against each shadowed creature',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'conditional_accuracy_bonus',
      accuracyModifier:
        strCapture(m, 'sign') === '-' ? -intCapture(m, 'amount') : intCapture(m, 'amount'),
    }),
  ),
  pat(
    'spell_acc_bonus_vs_other_target',
    'you gain a {sign:sign} {amount:int} accuracy bonus with {det:the|this} attack against each target other than yourself',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'conditional_accuracy_bonus',
      accuracyModifier:
        strCapture(m, 'sign') === '-' ? -intCapture(m, 'amount') : intCapture(m, 'amount'),
    }),
  ),
  pat(
    'spell_acc_bonus_per_size_or_weight_category',
    'you gain a {sign:sign} {amount:int} accuracy bonus for each {metric:size|weight} category by which the {noun:corpse|fire|target} is {comp:larger|heavier} than {base:areaSize}',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'conditional_accuracy_bonus',
      accuracyModifier:
        strCapture(m, 'sign') === '-' ? -intCapture(m, 'amount') : intCapture(m, 'amount'),
    }),
  ),
  pat(
    'spell_acc_bonus_consecutive_turns',
    'for each previous consecutive turn in which you used this ability , you gain a {sign:sign} {amount:int} accuracy bonus with the strike , up to a maximum of {capSign:sign} {cap:int}',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'conditional_accuracy_bonus',
      accuracyModifier: intCapture(m, 'amount'),
    }),
  ),
  pat(
    'spell_acc_bonus_if_you_do_strike',
    'if you do , you gain a {sign:sign} {amount:int} accuracy bonus with the strike',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'conditional_accuracy_bonus',
      accuracyModifier:
        strCapture(m, 'sign') === '-' ? -intCapture(m, 'amount') : intCapture(m, 'amount'),
    }),
  ),
  pat(
    'spell_acc_bonus_if_you_do_ability',
    'if you do , you gain a {sign:sign} {amount:int} accuracy bonus with that ability this turn',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'conditional_accuracy_bonus',
      accuracyModifier:
        strCapture(m, 'sign') === '-' ? -intCapture(m, 'amount') : intCapture(m, 'amount'),
    }),
  ),
  pat(
    'spell_acc_bonus_if_full_hp',
    'if you are at full hit points at that time , you gain a {sign:sign} {amount:int} accuracy bonus with this attack',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'conditional_accuracy_bonus',
      accuracyModifier:
        strCapture(m, 'sign') === '-' ? -intCapture(m, 'amount') : intCapture(m, 'amount'),
    }),
  ),
  pat(
    'spell_acc_bonus_if_target_plant',
    'if the target is a plant , including plant creatures , you gain a {sign:sign} {amount:int} accuracy bonus with the attack',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'conditional_accuracy_bonus',
      accuracyModifier:
        strCapture(m, 'sign') === '-' ? -intCapture(m, 'amount') : intCapture(m, 'amount'),
    }),
  ),
  pat(
    'spell_acc_bonus_single_creature_area',
    'if all spaces in that area are occupied by a single creature , you gain a {sign:sign} {amount:int} accuracy bonus against that creature',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'conditional_accuracy_bonus',
      accuracyModifier:
        strCapture(m, 'sign') === '-' ? -intCapture(m, 'amount') : intCapture(m, 'amount'),
    }),
  ),
  pat(
    'spell_acc_bonus_briefly_against_target',
    'you briefly gain a {sign:sign} {amount:int} accuracy bonus against that target',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'conditional_accuracy_bonus',
      accuracyModifier:
        strCapture(m, 'sign') === '-' ? -intCapture(m, 'amount') : intCapture(m, 'amount'),
    }),
  ),
  pat(
    'spell_strike_ignores_miss_chances_acc',
    'the strike ignores all miss chances and gains a {sign:sign} {amount:int} accuracy bonus',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'conditional_accuracy_bonus',
      accuracyModifier:
        strCapture(m, 'sign') === '-' ? -intCapture(m, 'amount') : intCapture(m, 'amount'),
    }),
  ),
  pat(
    'spell_target_ranged_acc_and_effect',
    'until your next turn , the target gains a {sign:sign} {amount:int} accuracy bonus with ranged strikes and is {effect:effect}',
    (m) => ({
      kind: 'target_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'brief',
    }),
  ),
  pat(
    'spell_target_effect_and_acc_bonus',
    'until your next turn , the target is {effect:effect} and gains a {sign:sign} {amount:int} accuracy bonus',
    (m) => ({
      kind: 'target_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'brief',
    }),
  ),
  pat(
    'spell_target_briefly_becomes_effect_and_acc',
    'the target briefly becomes {effect:effect} and gains a {sign:sign} {amount:int} accuracy bonus',
    (m) => ({
      kind: 'target_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'brief',
    }),
  ),
  pat(
    'spell_end_next_turn_self_effect_and_acc',
    'at the end of your next turn , you briefly become {effect:effect} and gain a {sign:sign} {amount:int} accuracy bonus',
    (m) => ({
      kind: 'self_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'brief',
    }),
  ),

  // --- 4. Critical hit / On injury / If the target is injured riders ---
  pat('spell_damage_not_doubled_by_crits', 'this damage is not doubled by critical hits', () => ({
    kind: 'clause_annotation',
    tag: 'not_doubled_note',
  })),
  pat(
    'spell_crit_hit_target_effect',
    'critical hit : the target is [isBrief: briefly] {effect:effect} [asCond: as a condition]',
    (m) => ({
      kind: 'target_effect',
      effect: effectCapture(m, 'effect'),
      duration: m.flags.isBrief ? 'brief' : 'condition',
      requiresCrit: true,
    }),
  ),
  pat(
    'spell_on_injury_target_effect',
    'on injury {sep::|,} the target is [isBrief: briefly] {effect:effect} [asCond: as a condition]',
    (m) => ({
      kind: 'target_effect',
      effect: effectCapture(m, 'effect'),
      duration: m.flags.isBrief ? 'brief' : 'condition',
    }),
  ),
  pat(
    'spell_if_it_was_injured_target_effect',
    'if it was injured [byStrike: by the strike] , it is [also: also] {effect:effect} [byYou: by you] [asCond: as a condition]',
    (m) => ({
      kind: 'target_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'condition',
    }),
  ),
  pat(
    'spell_if_it_injured_target_effect_pair',
    'if it is injured , it is [also: also] {eff1:effect} and {eff2:effect} as a [single: single] condition',
    (m) => ({
      kind: 'target_effect_pair',
      effects: [effectCapture(m, 'eff1'), effectCapture(m, 'eff2')],
      duration: 'condition',
    }),
    { priorityGroup: 'target_injured_condition', priority: 20 },
  ),
  pat(
    'spell_while_it_injured_target_effect',
    '[inAdd: in addition ,] while it is injured , it is {effect:effect}',
    (m) => ({
      kind: 'target_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'condition',
    }),
    { priorityGroup: 'spell_while_injured', priority: 10 },
  ),
  pat(
    'spell_while_target_injured_target_effect',
    '[inAdd: in addition ,] while the target is injured , it is {effect:effect}',
    (m) => ({
      kind: 'target_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'condition',
    }),
    { priorityGroup: 'spell_while_injured', priority: 10 },
  ),
  pat(
    'spell_while_it_injured_target_effect_pair',
    '[inAdd: in addition ,] while it is injured , it is {eff1:effect} and {eff2:effect}',
    (m) => ({
      kind: 'target_effect_pair',
      effects: [effectCapture(m, 'eff1'), effectCapture(m, 'eff2')],
      duration: 'condition',
    }),
    { priorityGroup: 'spell_while_injured', priority: 20 },
  ),
  pat(
    'spell_while_target_injured_target_effect_pair',
    '[inAdd: in addition ,] while the target is injured , it is {eff1:effect} and {eff2:effect}',
    (m) => ({
      kind: 'target_effect_pair',
      effects: [effectCapture(m, 'eff1'), effectCapture(m, 'eff2')],
      duration: 'condition',
    }),
    { priorityGroup: 'spell_while_injured', priority: 20 },
  ),
  pat(
    'spell_crit_against_you_self_effect',
    'whenever a damaging attack would get a critical hit against you , you automatically become briefly {effect:effect} , protecting you from the triggering attack',
    (m) => ({
      kind: 'self_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'brief',
    }),
  ),

  // --- 5. Remaining strike, reactive attack, area attack, prone, and delayed damage variants ---
  pat(
    'spell_then_mundane_melee_strike',
    'then , you can make a mundane melee strike',
    () => ({ kind: 'strike', isMelee: true, isDualStrike: false, strikeCount: 1 }),
    { priorityGroup: 'make_strike', priority: 13 },
  ),
  pat(
    'spell_strike_metallic_weapon',
    'make a strike using a metallic weapon',
    () => ({ kind: 'strike', isMelee: false, isDualStrike: false, strikeCount: 1 }),
    { priorityGroup: 'make_strike', priority: 13 },
  ),
  pat(
    'spell_atk_lightward_reactive',
    'in addition , whenever a creature within {range:rangeBand} range attacks you , make a reactive attack vs . {def1:defense} against them',
    (m) => ({
      kind: 'attack_single',
      defenses: defenseList(m),
      range: toRangeBandCode(strCapture(m, 'range')),
    }),
    { priorityGroup: 'attack_vs', priority: 16 },
  ),
  pat(
    'spell_atk_thorns_reactive',
    'in addition , whenever a creature makes a melee attack against you using a free hand or non-long weapon , make a reactive attack vs . {def1:defense} against them',
    (m) => ({ kind: 'attack_single', defenses: defenseList(m), range: 'adjacent' }),
    { priorityGroup: 'attack_vs', priority: 16 },
  ),
  pat(
    'spell_atk_spore_cloud',
    'make an attack vs . {def1:defense} against all creatures in a {size:areaSize} radius zone within {range:rangeBand} range',
    (m) => ({
      kind: 'attack_area',
      defenses: defenseList(m),
      shape: 'radius',
      size: toAreaSizeCode(strCapture(m, 'size')),
      range: toRangeBandCode(strCapture(m, 'range')),
      selector: 'everything',
    }),
    { priorityGroup: 'attack_vs', priority: 16 },
  ),
  pat(
    'spell_atk_still_dancing_shadows',
    'make an attack vs . {def1:defense} against all shadowed creatures in a {size:areaSize} radius within {range:rangeBand} range',
    (m) => ({
      kind: 'attack_area',
      defenses: defenseList(m),
      shape: 'radius',
      size: toAreaSizeCode(strCapture(m, 'size')),
      range: toRangeBandCode(strCapture(m, 'range')),
      selector: 'everything',
    }),
    { priorityGroup: 'attack_vs', priority: 16 },
  ),
  pat(
    'spell_atk_bloodfuel_blast',
    'make an attack vs . {def1:defense} and {def2:defense} against everything within a {size:areaSize} cone from you',
    (m) => ({
      kind: 'attack_area',
      defenses: defenseList(m),
      shape: 'cone',
      size: toAreaSizeCode(strCapture(m, 'size')),
      selector: 'everything',
      from: 'you',
    }),
    { priorityGroup: 'attack_vs', priority: 16 },
  ),
  pat(
    'spell_atk_corpse_explosion',
    'make an attack vs . {def1:defense} and {def2:defense} against everything within a {size:areaSize} radius from the corpse',
    (m) => ({
      kind: 'attack_area',
      defenses: defenseList(m),
      shape: 'radius',
      size: toAreaSizeCode(strCapture(m, 'size')),
      selector: 'everything',
    }),
    { priorityGroup: 'attack_vs', priority: 16 },
  ),
  pat(
    'spell_in_addition_target_falls_prone',
    'in addition , the target falls prone',
    () => ({ kind: 'target_effect', effect: 'prone', duration: 'brief' }),
    { priorityGroup: 'spell_condition_rider', priority: 12 },
  ),
  pat(
    'spell_target_knocked_prone',
    'the target is knocked prone',
    () => ({ kind: 'target_effect', effect: 'prone', duration: 'brief' }),
    { priorityGroup: 'target_effect_state', priority: 15 },
  ),
];
