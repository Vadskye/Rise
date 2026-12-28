/**
 * Instant spell attack, composite dice, higher-power basis, once-per-turn cap,
 * corrode DoT, defense-penalty, and conditional accuracy patterns (Layer 3, pure).
 * Combined into a single validated registry in `parser/clause_patterns.ts`.
 */

import type { PatternDef } from '@src/compiler/pattern_dsl';
import {
  AREA_SIZE_WORDS,
  RANGE_BAND_WORDS,
  SIGN_WORDS,
  defenseList,
  optStrCapture,
  parseDiceToken,
  pat,
  signedModifier,
  strCapture,
  toAreaSizeCode,
  toRangeBandCode,
  type ParsedClauseItem,
} from '@src/compiler/parser/patterns/shared';

function optionalAccMod(m: Parameters<Parameters<typeof pat>[2]>[0]): number | undefined {
  if (!m.flags.hasAcc) {
    return undefined;
  }
  return signedModifier(m, 'accSign', 'accAmount');
}

/** Spell attack, composite dice, higher-power, corrode DoT, and debuff pattern definitions. */
export const SPELL_ATTACK_DEBUFF_PATTERNS: readonly PatternDef<ParsedClauseItem>[] = [
  // --- Composite dice (`XdY+ZdW damage`, e.g. \damageranktwolow = `1d8+1d6 damage`) ---
  pat(
    'spell_composite_damage_dice',
    '{dice:dice} + {extraDice:dice} damage',
    (m) => ({
      kind: 'damage_formula',
      formula: {
        dice: parseDiceToken(strCapture(m, 'dice')),
        extraDice: parseDiceToken(strCapture(m, 'extraDice')),
      },
    }),
    { priorityGroup: 'damage_per_power', priority: 12 },
  ),
  pat(
    'spell_composite_damage_dice_plus_half_power',
    '{dice:dice} + {extraDice:dice} damage + half power',
    (m) => ({
      kind: 'damage_formula',
      formula: {
        dice: parseDiceToken(strCapture(m, 'dice')),
        extraDice: parseDiceToken(strCapture(m, 'extraDice')),
        powerFactor: 0.5,
      },
    }),
    { priorityGroup: 'damage_per_power', priority: 13 },
  ),
  pat(
    'spell_composite_damage_dice_plus_power',
    '{dice:dice} + {extraDice:dice} damage + power',
    (m) => ({
      kind: 'damage_formula',
      formula: {
        dice: parseDiceToken(strCapture(m, 'dice')),
        extraDice: parseDiceToken(strCapture(m, 'extraDice')),
        powerFactor: 1,
      },
    }),
    { priorityGroup: 'damage_per_power', priority: 13 },
  ),
  pat(
    'spell_composite_damage_dice_plus_per_power',
    '{dice:dice} + {extraDice:dice} damage plus {perDie:dice} per {perPower:int} power [doubleExtra: , and any extra damage is doubled]',
    (m) => ({
      kind: 'damage_formula',
      formula: {
        dice: parseDiceToken(strCapture(m, 'dice')),
        extraDice: parseDiceToken(strCapture(m, 'extraDice')),
        powerPerDie: {
          die: parseDiceToken(strCapture(m, 'perDie')),
          powerPer: Number.parseInt(strCapture(m, 'perPower'), 10),
        },
        ...(m.flags.doubleExtra ? { doubleExtraDamage: true } : {}),
      },
    }),
    { priorityGroup: 'damage_per_power', priority: 14 },
  ),

  // --- Standalone `XdY damage` (from \damagerank*low macros) ---
  pat(
    'spell_standalone_damage_dice',
    '{dice:dice} damage',
    (m) => ({
      kind: 'damage_formula',
      formula: {
        dice: parseDiceToken(strCapture(m, 'dice')),
      },
    }),
    { priorityGroup: 'damage_per_power', priority: 1 },
  ),

  // --- `higher of your magical power and your mundane power` (spells) ---
  pat(
    'spell_higher_power_basis_strike',
    'you [can: can] use the higher of your magical power and [your2: your] mundane power to determine your damage with the strike [seePower: ( see power )]',
    () => ({ kind: 'higher_power_basis' }),
    { priorityGroup: 'higher_power_basis', priority: 10 },
  ),
  pat(
    'spell_higher_power_basis_spell',
    'you [can: can] use the higher of your magical power and [your2: your] mundane power to determine your damage with this {noun:spell|attack}',
    () => ({ kind: 'higher_power_basis' }),
    { priorityGroup: 'higher_power_basis', priority: 9 },
  ),

  // --- Spell `make an attack vs. <def> against ...` variants ---
  pat(
    'spell_attack_vs_count_creatures_range',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] [hasAcc: with a {accSign:sign} {accAmount:int} accuracy {accLabel:bonus|penalty}] against [upTo: up to] {count:int} {noun:creature|creatures} within {range:rangeBand} range',
    (m) => {
      const accuracyModifier = optionalAccMod(m);
      return {
        kind: 'attack_single',
        defenses: defenseList(m),
        range: toRangeBandCode(strCapture(m, 'range')),
        ...(accuracyModifier !== undefined ? { accuracyModifier } : {}),
      };
    },
    { priorityGroup: 'attack_vs', priority: 14 },
  ),
  pat(
    'spell_attack_vs_up_one_creature_range',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against up {count:int} {noun:creature|creatures} within {range:rangeBand} range',
    (m) => ({
      kind: 'attack_single',
      defenses: defenseList(m),
      range: toRangeBandCode(strCapture(m, 'range')),
    }),
    { priorityGroup: 'attack_vs', priority: 13 },
  ),
  pat(
    'spell_attack_vs_creature_range_acc',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] with a {accSign:sign} {accAmount:int} accuracy {accLabel:bonus|penalty} against a creature within {range:rangeBand} range',
    (m) => ({
      kind: 'attack_single',
      defenses: defenseList(m),
      range: toRangeBandCode(strCapture(m, 'range')),
      accuracyModifier: signedModifier(m, 'accSign', 'accAmount'),
    }),
    { priorityGroup: 'attack_vs', priority: 13 },
  ),
  pat(
    'spell_attack_vs_something_range_acc',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] with a {accSign:sign} {accAmount:int} accuracy {accLabel:bonus|penalty} against something within {range:rangeBand} range',
    (m) => ({
      kind: 'attack_single',
      defenses: defenseList(m),
      range: toRangeBandCode(strCapture(m, 'range')),
      accuracyModifier: signedModifier(m, 'accSign', 'accAmount'),
    }),
    { priorityGroup: 'attack_vs', priority: 13 },
  ),
  pat(
    'spell_attack_vs_something_touch',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] [hasAcc: with a {accSign:sign} {accAmount:int} accuracy {accLabel:bonus|penalty}] against something you touch',
    (m) => {
      const accuracyModifier = optionalAccMod(m);
      return {
        kind: 'attack_single',
        defenses: defenseList(m),
        range: 'adjacent',
        ...(accuracyModifier !== undefined ? { accuracyModifier } : {}),
      };
    },
    { priorityGroup: 'attack_vs', priority: 13 },
  ),
  pat(
    'spell_attack_vs_something_adjacent',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] [hasAcc: with a {accSign:sign} {accAmount:int} accuracy {accLabel:bonus|penalty}] against something adjacent to you',
    (m) => {
      const accuracyModifier = optionalAccMod(m);
      return {
        kind: 'attack_single',
        defenses: defenseList(m),
        range: 'adjacent',
        ...(accuracyModifier !== undefined ? { accuracyModifier } : {}),
      };
    },
    { priorityGroup: 'attack_vs', priority: 13 },
  ),
  pat(
    'spell_attack_vs_width_line_from_you',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against everything in a {size:areaSize} [hasLong: long] , {width:int} ft . wide line from you',
    (m) => ({
      kind: 'attack_area',
      defenses: defenseList(m),
      shape: 'line',
      size: toAreaSizeCode(strCapture(m, 'size')),
      widthFt: Number.parseInt(strCapture(m, 'width'), 10),
      selector: 'everything',
      from: 'you',
    }),
    { priorityGroup: 'attack_vs', priority: 14 },
  ),
  pat(
    'spell_attack_vs_area_within_range',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against everything within {article:a|an} {size:areaSize} {shape:areaShape} within {range:rangeBand} range',
    (m) => ({
      kind: 'attack_area',
      defenses: defenseList(m),
      shape: strCapture(m, 'shape') as 'burst' | 'cone' | 'line' | 'radius',
      size: toAreaSizeCode(strCapture(m, 'size')),
      range: toRangeBandCode(strCapture(m, 'range')),
      selector: 'everything',
    }),
    { priorityGroup: 'attack_vs', priority: 13 },
  ),
  pat(
    'spell_attack_vs_self_and_enemies_adjacent',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against yourself and all enemies adjacent to you',
    (m) => ({
      kind: 'attack_area',
      defenses: defenseList(m),
      shape: 'radius',
      size: 'tiny',
      selector: 'everything',
      from: 'you',
    }),
    { priorityGroup: 'attack_vs', priority: 13 },
  ),
  pat(
    'spell_attack_vs_enemies_area_radius_range',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against all enemies in a {size:areaSize} {shape:areaShape} within {range:rangeBand} range',
    (m) => {
      const rangeWord = optStrCapture(m, 'range');
      return {
        kind: 'attack_area',
        defenses: defenseList(m),
        shape: strCapture(m, 'shape') as 'burst' | 'cone' | 'line' | 'radius',
        size: toAreaSizeCode(strCapture(m, 'size')),
        ...(rangeWord ? { range: toRangeBandCode(rangeWord) } : {}),
        selector: 'enemies',
      };
    },
    { priorityGroup: 'attack_vs', priority: 12 },
  ),

  // --- `once per turn per target` ---
  pat(
    'spell_once_per_turn_per_target',
    'you can only attack a given target with this spell once per turn',
    () => ({
      kind: 'clause_annotation',
      tag: 'once_per_turn_per_target',
    }),
  ),
  pat(
    'spell_once_per_turn_make_attack',
    'you can only make this attack against a given target once per turn',
    () => ({
      kind: 'clause_annotation',
      tag: 'once_per_turn_per_target',
    }),
  ),
  pat(
    'spell_once_per_turn_individual',
    'you can only attack any individual creature once per turn in this way',
    () => ({
      kind: 'clause_annotation',
      tag: 'once_per_turn_per_target',
    }),
  ),

  // --- `(target) choose up to <N> creatures from among yourself and your allies` ---
  pat(
    'spell_choose_up_to_creatures_self_allies',
    'choose up to {count:int} creatures from among yourself and your allies within {range:rangeBand} range',
    () => ({
      kind: 'ally_boon_target',
      targetScope: 'self_and_allies',
    }),
  ),
  pat(
    'spell_can_choose_up_to_targets_self_allies',
    'you can choose up to {count:int} targets from among yourself and your allies within {range:rangeBand} range',
    () => ({
      kind: 'ally_boon_target',
      targetScope: 'self_and_allies',
    }),
  ),
  pat(
    'spell_choose_up_to_allies_range',
    'choose up to {count:int} allies within {range:rangeBand} range',
    () => ({
      kind: 'ally_boon_target',
      targetScope: 'ally',
    }),
  ),

  // --- `corrodes for <dice> damage + half power` (acid/toxic DoT) ---
  pat(
    'spell_corrodes_for_dice_plus_half_power',
    'the target [hasAlso: also] briefly corrodes for {dice:dice} damage + half power',
    (m) => ({
      kind: 'dot_clause',
      effect: 'corrode',
      duration: 'brief',
      formula: {
        kind: 'dice_plus_power',
        damage: {
          dice: parseDiceToken(strCapture(m, 'dice')),
          powerFactor: 0.5,
        },
      },
    }),
  ),
  pat(
    'spell_corrodes_for_dice_plus_power',
    'the target [hasAlso: also] briefly corrodes for {dice:dice} damage + power',
    (m) => ({
      kind: 'dot_clause',
      effect: 'corrode',
      duration: 'brief',
      formula: {
        kind: 'dice_plus_power',
        damage: {
          dice: parseDiceToken(strCapture(m, 'dice')),
          powerFactor: 1,
        },
      },
    }),
  ),
  pat(
    'spell_corrodes_for_composite_dice',
    'the target [hasAlso: also] briefly corrodes for {dice:dice} + {extraDice:dice} damage',
    (m) => ({
      kind: 'dot_clause',
      effect: 'corrode',
      duration: 'brief',
      formula: {
        kind: 'dice_plus_power',
        damage: {
          dice: parseDiceToken(strCapture(m, 'dice')),
          extraDice: parseDiceToken(strCapture(m, 'extraDice')),
        },
      },
    }),
  ),

  // --- Defense penalties vs. tags/projectiles (`Guiding Winds`, `Intense Guiding Winds`) ---
  {
    id: 'spell_target_defense_penalty_vs_tag_brief',
    slots: [
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: 'target' },
      { kind: 'literal', text: 'briefly' },
      { kind: 'literal', text: 'takes' },
      { kind: 'literal', text: 'a' },
      { kind: 'keyword', capture: 'sign', values: SIGN_WORDS },
      { kind: 'int', capture: 'amount' },
      { kind: 'literal', text: 'penalty' },
      { kind: 'literal', text: 'to' },
      { kind: 'literal', text: 'defenses' },
      { kind: 'literal', text: 'against' },
      { kind: 'rest', capture: 'tag' },
    ],
    build: (m) => ({
      kind: 'clause_annotation',
      tag: 'defense_penalty_vs_tag',
      value: signedModifier(m, 'sign', 'amount'),
    }),
  },
  {
    id: 'spell_target_defense_penalty_vs_tag_condition',
    slots: [
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: 'target' },
      { kind: 'literal', text: 'takes' },
      { kind: 'literal', text: 'a' },
      { kind: 'keyword', capture: 'sign', values: SIGN_WORDS },
      { kind: 'int', capture: 'amount' },
      { kind: 'literal', text: 'penalty' },
      { kind: 'literal', text: 'to' },
      { kind: 'literal', text: 'defenses' },
      { kind: 'literal', text: 'against' },
      { kind: 'rest', capture: 'tag' },
    ],
    build: (m) => ({
      kind: 'clause_annotation',
      tag: 'defense_penalty_vs_tag',
      value: signedModifier(m, 'sign', 'amount'),
    }),
  },

  // --- Conditional accuracy bonuses (e.g. body of water within short range) ---
  {
    id: 'spell_conditional_acc_bonus_water',
    priorityGroup: 'conditional_acc_bonus',
    priority: 10,
    slots: [
      { kind: 'literal', text: 'you' },
      { kind: 'literal', text: 'gain' },
      { kind: 'literal', text: 'a' },
      { kind: 'keyword', capture: 'sign', values: SIGN_WORDS },
      { kind: 'int', capture: 'amount' },
      { kind: 'literal', text: 'accuracy' },
      { kind: 'literal', text: 'bonus' },
      { kind: 'literal', text: 'with' },
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: 'attack' },
      { kind: 'literal', text: 'if' },
      { kind: 'literal', text: 'there' },
      { kind: 'literal', text: 'is' },
      { kind: 'literal', text: 'a' },
      { kind: 'keyword', capture: 'size', values: AREA_SIZE_WORDS },
      { kind: 'literal', text: 'or' },
      { kind: 'literal', text: 'larger' },
      { kind: 'literal', text: 'body' },
      { kind: 'literal', text: 'of' },
      { kind: 'literal', text: 'water' },
      { kind: 'literal', text: 'within' },
      { kind: 'keyword', capture: 'range', values: RANGE_BAND_WORDS },
      { kind: 'literal', text: 'range' },
    ],
    build: (m) => ({
      kind: 'clause_annotation',
      tag: 'conditional_accuracy_bonus',
      accuracyModifier: signedModifier(m, 'sign', 'amount'),
    }),
  },
  {
    id: 'spell_conditional_acc_bonus_general',
    priorityGroup: 'conditional_acc_bonus',
    priority: 1,
    slots: [
      { kind: 'literal', text: 'you' },
      { kind: 'literal', text: 'gain' },
      { kind: 'literal', text: 'a' },
      { kind: 'keyword', capture: 'sign', values: SIGN_WORDS },
      { kind: 'int', capture: 'amount' },
      { kind: 'literal', text: 'accuracy' },
      { kind: 'literal', text: 'bonus' },
      { kind: 'literal', text: 'with' },
      { kind: 'keyword', capture: 'subj', values: ['the', 'this'] },
      { kind: 'literal', text: 'attack' },
      { kind: 'literal', text: 'if' },
      { kind: 'rest', capture: 'cond' },
    ],
    build: (m) => ({
      kind: 'clause_annotation',
      tag: 'conditional_accuracy_bonus',
      accuracyModifier: signedModifier(m, 'sign', 'amount'),
    }),
  },
  {
    id: 'spell_conditional_acc_bonus_if_or_against',
    priorityGroup: 'conditional_acc_bonus',
    priority: 0,
    slots: [
      { kind: 'literal', text: 'you' },
      { kind: 'literal', text: 'gain' },
      { kind: 'literal', text: 'a' },
      { kind: 'keyword', capture: 'sign', values: SIGN_WORDS },
      { kind: 'int', capture: 'amount' },
      { kind: 'literal', text: 'accuracy' },
      { kind: 'literal', text: 'bonus' },
      { kind: 'keyword', capture: 'prep', values: ['if', 'against'] },
      { kind: 'rest', capture: 'cond' },
    ],
    build: (m) => ({
      kind: 'clause_annotation',
      tag: 'conditional_accuracy_bonus',
      accuracyModifier: signedModifier(m, 'sign', 'amount'),
    }),
  },
  {
    id: 'spell_conditional_acc_penalty_against',
    priorityGroup: 'conditional_acc_bonus',
    priority: 0,
    slots: [
      { kind: 'literal', text: 'you' },
      { kind: 'literal', text: 'take' },
      { kind: 'literal', text: 'a' },
      { kind: 'keyword', capture: 'sign', values: SIGN_WORDS },
      { kind: 'int', capture: 'amount' },
      { kind: 'literal', text: 'penalty' },
      { kind: 'literal', text: 'to' },
      { kind: 'literal', text: 'accuracy' },
      { kind: 'literal', text: 'with' },
      { kind: 'literal', text: 'this' },
      { kind: 'literal', text: 'attack' },
      { kind: 'literal', text: 'against' },
      { kind: 'rest', capture: 'cond' },
    ],
    build: (m) => ({
      kind: 'clause_annotation',
      tag: 'conditional_accuracy_bonus',
      accuracyModifier: signedModifier(m, 'sign', 'amount'),
    }),
  },
  pat(
    'spell_if_sustained_acc_bonus',
    'if you sustained the spell , you gain a {sign:sign} {amount:int} accuracy bonus with the attack',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'conditional_accuracy_bonus',
      accuracyModifier: signedModifier(m, 'sign', 'amount'),
    }),
  ),
  pat(
    'spell_attack_vs_count_targets_range',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against [upTo: up to] {count:int} targets within {range:rangeBand} range',
    (m) => ({
      kind: 'attack_single',
      defenses: defenseList(m),
      range: toRangeBandCode(strCapture(m, 'range')),
    }),
    { priorityGroup: 'attack_vs', priority: 14 },
  ),
  pat(
    'spell_attack_vs_creature_touch_article',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against a creature you touch',
    (m) => ({
      kind: 'attack_single',
      defenses: defenseList(m),
      range: 'adjacent',
    }),
    { priorityGroup: 'attack_vs', priority: 14 },
  ),
  pat(
    'spell_attack_vs_creature_touch_count',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against {count:int} creature you touch',
    (m) => ({
      kind: 'attack_single',
      defenses: defenseList(m),
      range: 'adjacent',
    }),
    { priorityGroup: 'attack_vs', priority: 14 },
  ),
  pat(
    'spell_attack_vs_adjacent_creature',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against an adjacent creature',
    (m) => ({
      kind: 'attack_single',
      defenses: defenseList(m),
      range: 'adjacent',
    }),
    { priorityGroup: 'attack_vs', priority: 14 },
  ),
  pat(
    'spell_attack_vs_each_creature_area_range',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against each creature in a {size:areaSize} {shape:areaShape} within {range:rangeBand} range',
    (m) => ({
      kind: 'attack_area',
      defenses: defenseList(m),
      shape: strCapture(m, 'shape') as 'burst' | 'cone' | 'line' | 'radius',
      size: toAreaSizeCode(strCapture(m, 'size')),
      range: toRangeBandCode(strCapture(m, 'range')),
      selector: 'everything',
    }),
    { priorityGroup: 'attack_vs', priority: 13 },
  ),
  pat(
    'spell_attack_vs_everything_in_the_area',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against everything in the area',
    (m) => ({
      kind: 'attack_area',
      defenses: defenseList(m),
      shape: 'radius',
      size: 'small',
      selector: 'everything',
    }),
    { priorityGroup: 'attack_vs', priority: 13 },
  ),
  pat(
    'spell_attack_vs_all_creatures_area_from_you',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against all creatures within a {size:areaSize} {shape:areaShape} from you',
    (m) => ({
      kind: 'attack_area',
      defenses: defenseList(m),
      shape: strCapture(m, 'shape') as 'burst' | 'cone' | 'line' | 'radius',
      size: toAreaSizeCode(strCapture(m, 'size')),
      selector: 'everything',
      from: 'you',
    }),
    { priorityGroup: 'attack_vs', priority: 13 },
  ),
  pat(
    'spell_attack_vs_creature_in_range',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against {count:int} creature in {range:rangeBand} range',
    (m) => ({
      kind: 'attack_single',
      defenses: defenseList(m),
      range: toRangeBandCode(strCapture(m, 'range')),
    }),
    { priorityGroup: 'attack_vs', priority: 13 },
  ),
  pat(
    'spell_attack_vs_qualified_creature_range',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against {count:int} {qual:mortal|shadowed|living|undead|elemental} creature within {range:rangeBand} range',
    (m) => ({
      kind: 'attack_single',
      defenses: defenseList(m),
      range: toRangeBandCode(strCapture(m, 'range')),
    }),
    { priorityGroup: 'attack_vs', priority: 13 },
  ),
  pat(
    'spell_attack_vs_article_qualified_creature_range',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against a {qual:mortal|shadowed|living|undead|elemental} creature within {range:rangeBand} range',
    (m) => ({
      kind: 'attack_single',
      defenses: defenseList(m),
      range: toRangeBandCode(strCapture(m, 'range')),
    }),
    { priorityGroup: 'attack_vs', priority: 13 },
  ),
  pat(
    'spell_attack_vs_all_shadowed_area',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against all shadowed creatures in a {size:areaSize} {shape:areaShape} from you',
    (m) => ({
      kind: 'attack_area',
      defenses: defenseList(m),
      shape: strCapture(m, 'shape') as 'burst' | 'cone' | 'line' | 'radius',
      size: toAreaSizeCode(strCapture(m, 'size')),
      selector: 'everything',
      from: 'you',
    }),
    { priorityGroup: 'attack_vs', priority: 13 },
  ),
  pat(
    'spell_burn_bleed_dot_brief_half_power',
    'the target [hasAlso: also] briefly {dotVerb:burns|bleeds} for {dice:dice} damage + half power',
    (m) => ({
      kind: 'dot_clause',
      effect: strCapture(m, 'dotVerb') === 'burns' ? 'burn' : 'bleed',
      duration: 'brief',
      formula: {
        kind: 'dice_plus_power',
        damage: {
          dice: parseDiceToken(strCapture(m, 'dice')),
          powerFactor: 0.5,
        },
      },
    }),
    { priorityGroup: 'burn_for_damage', priority: 15 },
  ),
  pat(
    'spell_burn_bleed_corrode_dot_condition_half_power',
    'the target [hasAlso: also] {dotVerb:burns|bleeds|corrodes} for {dice:dice} damage + half power as a condition',
    (m) => {
      const verb = strCapture(m, 'dotVerb');
      return {
        kind: 'dot_clause',
        effect: verb === 'burns' ? 'burn' : verb === 'bleeds' ? 'bleed' : 'corrode',
        duration: 'condition',
        formula: {
          kind: 'dice_plus_power',
          damage: {
            dice: parseDiceToken(strCapture(m, 'dice')),
            powerFactor: 0.5,
          },
        },
      };
    },
  ),
  pat(
    'spell_delayed_damage_end_of_next_turn',
    'at the end of its next turn , it takes {dice:dice} damage + half power',
    (m) => ({
      kind: 'damage_formula',
      formula: {
        dice: parseDiceToken(strCapture(m, 'dice')),
        powerFactor: 0.5,
      },
    }),
    { priorityGroup: 'delayed_damage_next_turn', priority: 12 },
  ),
  pat(
    'spell_delayed_damage_end_of_next_turn_per_mag_power',
    'at the end of its next turn , it takes {dice:dice} damage per {perPower:int} magical power',
    (m) => ({
      kind: 'damage_formula',
      formula: {
        dice: parseDiceToken(strCapture(m, 'dice')),
        powerPerDie: {
          die: parseDiceToken(strCapture(m, 'dice')),
          powerPer: Number.parseInt(strCapture(m, 'perPower'), 10),
        },
      },
    }),
    { priorityGroup: 'delayed_damage_next_turn', priority: 12 },
  ),
  pat(
    'spell_delayed_damage_end_of_next_turn_bare',
    'at the end of its next turn , it takes {dice:dice} damage',
    (m) => ({
      kind: 'damage_formula',
      formula: {
        dice: parseDiceToken(strCapture(m, 'dice')),
      },
    }),
    { priorityGroup: 'delayed_damage_next_turn', priority: 10 },
  ),
  pat(
    'spell_extra_damage_applies_to_both',
    'any extra damage applies to both the initial damage and the {dotNoun:burning|bleeding|corroding} damage',
    () => ({
      kind: 'clause_annotation',
      tag: 'choose_target_note',
    }),
  ),
  {
    id: 'spell_attack_automatically_fails_unless',
    slots: [
      { kind: 'literal', text: 'this' },
      { kind: 'literal', text: 'attack' },
      { kind: 'literal', text: 'automatically' },
      { kind: 'literal', text: 'fails' },
      { kind: 'literal', text: 'unless' },
      { kind: 'rest', capture: 'cond' },
    ],
    build: () => ({
      kind: 'clause_annotation',
      tag: 'choose_target_note',
    }),
  },
];
