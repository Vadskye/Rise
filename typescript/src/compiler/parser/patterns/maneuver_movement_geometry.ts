/**
 * Maneuver charges, movement paths, multi-strike/invisible dashes, wild swings,
 * shrapnel surface blasts, delayed volleys, and special geometry patterns
 * (Layer 3, pure). Combined into a single validated registry in
 * `parser/clause_patterns.ts`.
 */

import type { PatternDef } from '@src/compiler/pattern_dsl';
import {
  intCapture,
  parseDiceToken,
  pat,
  signedModifier,
  strCapture,
  toAreaSizeCode,
  toRangeBandCode,
  toRiseDefense,
  type ParsedClauseItem,
} from '@src/compiler/parser/patterns/shared';

type AnnotationTag = Extract<ParsedClauseItem, { readonly kind: 'clause_annotation' }>['tag'];

const MULT_WORDS: Readonly<Record<string, number>> = { double: 2, triple: 3, quadruple: 4 };

const note = (id: string, template: string, tag: AnnotationTag): PatternDef<ParsedClauseItem> =>
  pat(id, template, () => ({ kind: 'clause_annotation', tag }));

/** Movement, charge, wild-swing, surface-blast, delayed-volley, and geometry patterns. */
export const MANEUVER_MOVEMENT_GEOMETRY_PATTERNS: readonly PatternDef<ParsedClauseItem>[] = [
  // --- Brute Force: Wild Swing/+ ---
  note(
    'wild_swing_choose_targets',
    'you choose {count:int} valid targets for the strike instead of 1',
    'random_target_note',
  ),
  pat(
    'wild_swing_random_target',
    'randomly determine which of the {count:int} targets is the real target of the strike',
    (m) => ({
      kind: 'spatial_rider',
      rider: { kind: 'random_target', candidateCount: intCapture(m, 'count') },
    }),
  ),
  note(
    'wild_swing_no_modify_targets',
    'effects that modify the number of targets you can hit , such as sweeping weapons , do not apply to this strike',
    'random_target_note',
  ),

  // --- Brute Force: Shrapnel Blast/+ ---
  pat(
    'shrapnel_blast_line_length',
    'the length of the line is equal to {feet:int} {unit:foot|feet} per point of damage you dealt to the surface , rounded to the nearest {inc:int} foot increment',
    (m) => ({
      kind: 'spatial_rider',
      rider: { kind: 'surface_blast', feetPerDamage: intCapture(m, 'feet') },
    }),
  ),

  // --- Brute Force: Boneshatter/+ ---
  pat(
    'boneshatter_repeat_strike_damage',
    "if your attack result hits the target's {def1:defense} defense , it immediately takes the damage from the strike again",
    (m) => ({
      kind: 'clause_annotation',
      tag: 'repeat_strike_damage',
      defense: toRiseDefense(strCapture(m, 'def1')),
    }),
  ),

  // --- Dirty Fighting: Quivering Palm/+ ---
  pat(
    'quivering_palm_injury_damage',
    'the target takes {dice:dice} damage plus {perDie:dice} per {perPower:int} power',
    (m) => ({
      kind: 'target_damage_clause',
      formula: {
        dice: parseDiceToken(strCapture(m, 'dice')),
        powerPerDie: {
          die: parseDiceToken(strCapture(m, 'perDie')),
          powerPer: intCapture(m, 'perPower'),
        },
      },
    }),
  ),

  // --- Flurry of Blows: Rain of Arrows/+ ---
  pat(
    'rain_choose_area_in_range',
    'choose a {size:areaSize} {shape:areaShape} within {range:rangeBand} range',
    (m) => ({
      kind: 'strike_target_area',
      area: {
        shape: strCapture(m, 'shape') as 'burst' | 'cone' | 'line' | 'radius',
        size: toAreaSizeCode(strCapture(m, 'size')),
        range: toRangeBandCode(strCapture(m, 'range')),
        selector: 'everything',
      },
    }),
  ),
  // Tolerates "their air" typo in Flurry of Blows: Rain of Arrows.
  note(
    'rain_shoot_volley',
    'you shoot a volley of projectiles into {det:the|their} air that arc towards that area',
    'rain_of_arrows_note',
  ),
  note(
    'rain_requires_shots',
    'this requires shooting a projectile weapon {count:int} times to cover the full area',
    'rain_of_arrows_note',
  ),
  // Tolerates singular "Creature" typo in Flurry of Blows: Rain of Arrows.
  note(
    'rain_awareness_check',
    '{noun:creature|creatures} can generally recognize the area that the arrows will land in with a dv {dv:int} awareness check',
    'rain_of_arrows_note',
  ),
  pat(
    'rain_delayed_strike_area',
    'at the start of your next turn , the arrows land , and you make a strike with your weapon from your last turn against all creatures in the area',
    () => ({
      kind: 'strike',
      isMelee: false,
      isDualStrike: false,
      strikeCount: 1,
    }),
  ),
  note('attack_is_reactive', 'the attack is a reactive attack', 'rain_of_arrows_note'),
  pat('on_miss_still_half_damage', 'on a miss , you still deal half damage', () => ({
    kind: 'on_miss_half_damage',
  })),
  pat(
    'rain_except_area_and_mult',
    'except that : the area increases to a {size:areaSize} {shape:areaShape} , and the strike deals {multWord:multWord} damage',
    (m) => ({
      kind: 'strike_target_area',
      area: {
        shape: strCapture(m, 'shape') as 'burst' | 'cone' | 'line' | 'radius',
        size: toAreaSizeCode(strCapture(m, 'size')),
        selector: 'everything',
      },
      globalMultiplier: MULT_WORDS[strCapture(m, 'multWord')],
    }),
  ),

  // --- Mobile Hunter: Momentous Impact ("deals deals" typo tolerated) ---
  pat(
    'momentous_impact_charge_bonus',
    'if you moved at least {feet:int} feet in a straight line towards your target this turn , the strike [dupDeals: deals] deals extra damage equal to half your power',
    () => ({
      kind: 'extra_damage_conditional',
      requires: 'moved_straight_20ft',
      powerFactor: 0.5,
    }),
  ),

  // --- Mobile Hunter: Charges & Reaping Harvest/+ ---
  pat(
    'charge_move_single_line',
    '[youCan: you can] move up to [isHalf: half] your [hasMovement: movement] speed in a single straight line without reducing your available movement',
    () => ({ kind: 'spatial_rider', rider: { kind: 'movement_path', mode: 'charge' } }),
  ),
  pat(
    'charge_move_straight_line',
    '[youCan: you can] move up to [isHalf: half] your [hasMovement: movement] speed in a straight line without reducing your available movement',
    () => ({ kind: 'spatial_rider', rider: { kind: 'movement_path', mode: 'charge' } }),
  ),
  pat(
    'charge_move_free',
    '[youCan: you can] move up to [isHalf: half] your [hasMovement: movement] speed without reducing your available movement',
    () => ({ kind: 'spatial_rider', rider: { kind: 'movement_path', mode: 'charge' } }),
  ),
  pat(
    'charge_also_melee_strike',
    'you can [hasAlso: also] make a melee strike [hasAcc: with a {accSign:sign} {accAmount:int} accuracy {accLabel:bonus|penalty}] [hasMult: that deals {multWord:multWord} damage]',
    (m) => {
      const acc = m.flags.hasAcc ? signedModifier(m, 'accSign', 'accAmount') : undefined;
      const mult = m.flags.hasMult ? MULT_WORDS[strCapture(m, 'multWord')] : undefined;
      return {
        kind: 'strike',
        isMelee: true,
        isDualStrike: false,
        strikeCount: 1,
        ...(acc !== undefined ? { accuracyModifier: acc } : {}),
        ...(mult !== undefined ? { globalMultiplier: mult } : {}),
      };
    },
    { priorityGroup: 'charge_also_melee_strike', priority: 0 },
  ),
  pat(
    'charge_also_melee_strike_weapon_mult',
    'you can [hasAlso: also] make a melee strike [hasAcc: with a {accSign:sign} {accAmount:int} accuracy {accLabel:bonus|penalty}] that deals {multWord:multWord} weapon damage',
    (m) => {
      const acc = m.flags.hasAcc ? signedModifier(m, 'accSign', 'accAmount') : undefined;
      const mult = MULT_WORDS[strCapture(m, 'multWord')];
      return {
        kind: 'strike',
        isMelee: true,
        isDualStrike: false,
        strikeCount: 1,
        ...(acc !== undefined ? { accuracyModifier: acc } : {}),
        weaponMultiplier: mult,
      };
    },
    { priorityGroup: 'charge_also_melee_strike', priority: 10 },
  ),
  pat(
    'charge_end_melee_strike',
    'at the end of {det:this|your} movement , you can make a melee strike [hasMult: that deals {multWord:multWord} damage]',
    (m) => {
      const mult = m.flags.hasMult ? MULT_WORDS[strCapture(m, 'multWord')] : undefined;
      return {
        kind: 'strike',
        isMelee: true,
        isDualStrike: false,
        strikeCount: 1,
        ...(mult !== undefined ? { globalMultiplier: mult } : {}),
      };
    },
  ),
  pat(
    'frenzied_charge_distance_acc',
    'if you moved at least {feet:int} feet during the charge , you gain a {sign:sign} {amount:int} accuracy bonus with the strike',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'charge_condition_bonus',
      value: signedModifier(m, 'sign', 'amount'),
    }),
  ),

  // --- Mobile Hunter: Push Through, Fall Back/+, Unbalancing Backstep ---
  note(
    'push_through_not_obstacle',
    'if the target is a creature , you briefly do not consider it to be an obstacle when moving through its space',
    'move_through_space_note',
  ),
  note(
    'push_through_no_end_space',
    'you still cannot end your movement in its space',
    'move_through_space_note',
  ),
  pat(
    'fall_back_add_speed',
    'you add [isHalf: half] your speed to your available movement',
    () => ({ kind: 'spatial_rider', rider: { kind: 'movement_path', mode: 'backstep' } }),
  ),
  note(
    'in_addition_choose_creature_see',
    'in addition , choose a creature you can see',
    'choose_target_note',
  ),
  pat('backstep_move_away', 'you can move up to {feet:int} feet away from that creature', () => ({
    kind: 'spatial_rider',
    rider: { kind: 'movement_path', mode: 'backstep' },
  })),

  // --- Mobile Hunter: Flash Sweep / Flash Flurry / Flash Charge (invisible movement path) ---
  pat(
    'flash_move_straight_line',
    'you can move in a straight line , reducing your available movement as normal',
    () => ({ kind: 'spatial_rider', rider: { kind: 'movement_path', mode: 'line' } }),
  ),
  pat(
    'flash_invisible_during_move',
    'during this movement , you move too quickly to be seen , making you invisible',
    () => ({
      kind: 'spatial_rider',
      rider: { kind: 'movement_path', mode: 'line', invisibleDuringMove: true },
    }),
  ),
  pat(
    'flash_invisible_single_strike',
    'while still invisible , you can make a melee strike that deals {multWord:multWord} [isWeapon: weapon] damage [duringMove: at any point during your movement]',
    (m) => {
      const mult = MULT_WORDS[strCapture(m, 'multWord')];
      return {
        kind: 'strike',
        isMelee: true,
        isDualStrike: false,
        strikeCount: 1,
        ...(m.flags.isWeapon ? { weaponMultiplier: mult } : { globalMultiplier: mult }),
      };
    },
  ),
  pat(
    'flash_invisible_multi_strikes',
    'while still invisible , you can make {count:int} melee strikes that deal {multWord:multWord} [isWeapon: weapon] damage [duringMove: at any point during your movement]',
    (m) => {
      const mult = MULT_WORDS[strCapture(m, 'multWord')];
      return {
        kind: 'strike',
        isMelee: true,
        isDualStrike: false,
        strikeCount: intCapture(m, 'count'),
        ...(m.flags.isWeapon ? { weaponMultiplier: mult } : { globalMultiplier: mult }),
      };
    },
  ),
  pat(
    'flash_arrive_invisible_strike',
    'when you arrive at your destination , you can make a melee strike there while still invisible',
    () => ({
      kind: 'strike',
      isMelee: true,
      isDualStrike: false,
      strikeCount: 1,
    }),
  ),
  note(
    'flash_become_visible_destination',
    'after making the {strikeWord:strike|strikes} , you become visible at your destination',
    'flash_reveal_note',
  ),

  // --- Mobile Hunter: Carve the Air/+ ---
  pat(
    'carve_the_air_midair_bonus',
    'if you are midair , you gain a {sign:sign} {amount:int} accuracy bonus with the strike',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'midair_accuracy_bonus',
      value: signedModifier(m, 'sign', 'amount'),
    }),
  ),
  pat(
    'carve_the_air_midair_target_bonus',
    'this bonus increases to {sign:sign} {amount:int} against each target of the strike that is also midair',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'midair_accuracy_bonus',
      value: signedModifier(m, 'sign', 'amount'),
    }),
  ),

  // --- Mobile Hunter: Leap Slam/+ ---
  pat('leap_slam_jump', 'you jump , reducing your available movement as normal', () => ({
    kind: 'spatial_rider',
    rider: { kind: 'movement_path', mode: 'move_and_strike' },
  })),
  pat(
    'leap_slam_land_attack',
    'when you land at the end of your turn , make a reactive attack vs . {def1:defense} against all enemies adjacent to you',
    (m) => ({
      kind: 'attack_area',
      defenses: [toRiseDefense(strCapture(m, 'def1'))],
      shape: 'radius',
      size: 'tiny',
      selector: 'enemies',
      from: 'you',
    }),
  ),
  pat(
    'leap_slam_jump_distance_acc',
    'you gain a {sign:sign} {amount:int} accuracy bonus with this attack for every {feet:int} feet of available movement that you spent on this jump',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'charge_condition_bonus',
      value: signedModifier(m, 'sign', 'amount'),
    }),
  ),
  pat(
    'except_damage_increases_per_power',
    'except that : the damage increases to {dice:dice} damage plus {perDie:dice} per {perPower:int} power',
    (m) => ({
      kind: 'damage_formula',
      formula: {
        dice: parseDiceToken(strCapture(m, 'dice')),
        powerPerDie: {
          die: parseDiceToken(strCapture(m, 'perDie')),
          powerPer: intCapture(m, 'perPower'),
        },
      },
    }),
  ),
];
