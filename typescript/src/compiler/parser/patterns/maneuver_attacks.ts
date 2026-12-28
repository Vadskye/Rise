/**
 * Maneuver core attack clause patterns: multipliers, ranged sneak attack,
 * area/line/range clauses, natural weapon strikes, and exertion conditions (Layer 3, pure).
 * Combined into a single validated registry in `parser/clause_patterns.ts`.
 */

import type { PatternDef, PatternMatch } from '@src/compiler/pattern_dsl';
import {
  defenseList,
  intCapture,
  optStrCapture,
  parseDiceToken,
  pat,
  signedModifier,
  strCapture,
  toAreaSizeCode,
  toRangeBandCode,
  type ParsedClauseItem,
} from '@src/compiler/parser/patterns/shared';

const MULTIPLIER_VALUE: Readonly<Record<string, number>> = {
  double: 2,
  triple: 3,
  quadruple: 4,
};

function readMultiplier(match: PatternMatch): number {
  const word = optStrCapture(match, 'multWord');
  return word ? MULTIPLIER_VALUE[word] : intCapture(match, 'multNum');
}

function multFields(
  mult: number,
  isWeapon: boolean,
): { readonly weaponMultiplier?: number; readonly globalMultiplier?: number } {
  return isWeapon ? { weaponMultiplier: mult } : { globalMultiplier: mult };
}

function accField(match: PatternMatch): { readonly accuracyModifier?: number } {
  return match.flags.hasAccuracyMod
    ? { accuracyModifier: signedModifier(match, 'accSign', 'accAmount') }
    : {};
}

function lineSizeFromFeet(lengthFt: number): 'tiny' | 'small' | 'med' | 'large' {
  if (lengthFt <= 5) {
    return 'tiny';
  }
  if (lengthFt <= 10) {
    return 'small';
  }
  if (lengthFt <= 20) {
    return 'med';
  }
  return 'large';
}

function buildSurfaceArea(match: PatternMatch): ParsedClauseItem {
  return {
    kind: 'strike_target_area',
    area: {
      shape: strCapture(match, 'shape') as 'burst' | 'cone' | 'line' | 'radius',
      size: toAreaSizeCode(strCapture(match, 'size')),
      selector: 'supported_by_surface',
      from: 'target_corner',
    },
  };
}

function buildMultStrike(
  match: PatternMatch,
  extra?: { readonly extraDamagePowerFactor?: 0.5 | 1; readonly weaponRequirement?: 'heavy' },
): ParsedClauseItem {
  return {
    kind: 'strike',
    isMelee: Boolean(match.flags.isMelee),
    isDualStrike: Boolean(match.flags.isDual),
    strikeCount: match.captures.count ? intCapture(match, 'count') : 1,
    ...accField(match),
    ...multFields(readMultiplier(match), Boolean(match.flags.isWeapon)),
    ...extra,
  };
}

/** Maneuver multiplier, ranged sneak attack, area/line/range, and exertion patterns. */
export const MANEUVER_ATTACK_PATTERNS: readonly PatternDef<ParsedClauseItem>[] = [
  // --- Multipliers & strike variants ---
  pat(
    'strike_word_mult',
    'make a [isMelee: melee] [isDual: dual] {strikeWord:strike|strikes} [hasAccuracyMod: with a {accSign:sign} {accAmount:int} accuracy {accLabel:bonus|penalty}] that deals {multWord:triple|quadruple} [isWeapon: weapon] damage [hasExtraHalf: and extra damage equal to half your power]',
    (m) => buildMultStrike(m, m.flags.hasExtraHalf ? { extraDamagePowerFactor: 0.5 } : undefined),
    { priorityGroup: 'make_strike', priority: 10 },
  ),
  pat(
    'strike_word_mult_extra_full',
    'make a [isMelee: melee] [isDual: dual] {strikeWord:strike|strikes} [hasAccuracyMod: with a {accSign:sign} {accAmount:int} accuracy {accLabel:bonus|penalty}] that deals {multWord:double|triple|quadruple} [isWeapon: weapon] damage and extra damage equal to your power',
    (m) => buildMultStrike(m, { extraDamagePowerFactor: 1 }),
    { priorityGroup: 'make_strike', priority: 12 },
  ),
  pat(
    'strike_double_weapon_extra_half',
    'make a [isMelee: melee] [isDual: dual] {strikeWord:strike|strikes} that deals double weapon damage and extra damage equal to half your power',
    (m) => ({
      kind: 'strike',
      isMelee: Boolean(m.flags.isMelee),
      isDualStrike: Boolean(m.flags.isDual),
      strikeCount: 1,
      weaponMultiplier: 2,
      extraDamagePowerFactor: 0.5,
    }),
    { priorityGroup: 'make_strike', priority: 12 },
  ),
  pat(
    'strike_double_weapon_triple_overall',
    'make a [isMelee: melee] strike that deals double weapon damage and triple damage overall',
    (m) => ({
      kind: 'strike',
      isMelee: Boolean(m.flags.isMelee),
      isDualStrike: false,
      strikeCount: 1,
      weaponMultiplier: 2,
      globalMultiplier: 3,
    }),
    { priorityGroup: 'make_strike', priority: 14 },
  ),
  pat(
    'strike_count_mult',
    'make {count:int} [isMelee: melee] [isDual: dual] {strikeWord:strike|strikes} [hasAccuracyMod: with a {accSign:sign} {accAmount:int} accuracy {accLabel:bonus|penalty}] that {dealWord:deal|deals} {multWord:double|triple|quadruple} [isWeapon: weapon] damage',
    (m) => buildMultStrike(m),
    { priorityGroup: 'make_strike', priority: 10 },
  ),
  pat(
    'strike_num_mult',
    'make a [isMelee: melee] [isDual: dual] {strikeWord:strike|strikes} that deals {multNum:int} times [isWeapon: weapon] damage',
    (m) => buildMultStrike(m),
    { priorityGroup: 'make_strike', priority: 10 },
  ),
  pat(
    'strike_num_mult_extra_half',
    'make a [isMelee: melee] {strikeWord:strike|strikes} that deals {multNum:int} times [isWeapon: weapon] damage and extra damage equal to half your power',
    (m) => buildMultStrike(m, { extraDamagePowerFactor: 0.5 }),
    { priorityGroup: 'make_strike', priority: 12 },
  ),
  pat(
    'strike_num_mult_extra_full',
    'make a [isMelee: melee] {strikeWord:strike|strikes} that deals {multNum:int} times [isWeapon: weapon] damage and extra damage equal to your power',
    (m) => buildMultStrike(m, { extraDamagePowerFactor: 1 }),
    { priorityGroup: 'make_strike', priority: 12 },
  ),
  pat(
    'strike_with_typo_double',
    'make a strike with that deals double damage',
    () => ({
      kind: 'strike',
      isMelee: false,
      isDualStrike: false,
      strikeCount: 1,
      globalMultiplier: 2,
    }),
    { priorityGroup: 'make_strike', priority: 10 },
  ),
  pat(
    'strike_heavy_mult',
    'make a [isMelee: melee] strike using a heavy weapon that deals {multWord:multWord} [isWeapon: weapon] damage',
    (m) => buildMultStrike(m, { weaponRequirement: 'heavy' }),
    { priorityGroup: 'make_strike', priority: 12 },
  ),
  pat(
    'strike_natural_punch_kick',
    'make a strike [hasMult: that deals {multWord:multWord} damage] using the punch / kick natural weapon',
    (m) => ({
      kind: 'strike',
      isMelee: false,
      isDualStrike: false,
      strikeCount: 1,
      weaponRequirement: 'natural_punch_kick',
      ...(m.flags.hasMult ? { globalMultiplier: readMultiplier(m) } : {}),
    }),
    { priorityGroup: 'make_strike', priority: 12 },
  ),
  pat(
    'strike_extra_damage_half_power',
    'make a [isMelee: melee] strike that deals extra damage equal to half your power',
    (m) => ({
      kind: 'strike',
      isMelee: Boolean(m.flags.isMelee),
      isDualStrike: false,
      strikeCount: 1,
      extraDamagePowerFactor: 0.5,
    }),
    { priorityGroup: 'make_strike', priority: 10 },
  ),
  pat(
    'strike_mult_followup',
    'the strike deals {multWord:multWord} damage',
    (m) => ({
      kind: 'strike_multiplier',
      globalMultiplier: readMultiplier(m),
    }),
    { priorityGroup: 'strike_mult_followup', priority: 10 },
  ),
  pat(
    'strike_mult_followup_weapon',
    'the strike deals {multWord:triple|quadruple} weapon damage',
    (m) => ({ kind: 'strike_multiplier', weaponMultiplier: readMultiplier(m) }),
  ),
  // --- Ranged Sneak Attack & ranged strikes ---
  pat(
    'strike_range_band',
    'make a [isMelee: melee] [isRanged: ranged] strike against a creature within {range:rangeBand} range',
    (m) => ({
      kind: 'strike',
      isMelee: Boolean(m.flags.isMelee),
      ...(m.flags.isRanged ? { isRanged: true } : {}),
      isDualStrike: false,
      strikeCount: 1,
      targetRange: toRangeBandCode(strCapture(m, 'range')),
    }),
    { priorityGroup: 'make_strike', priority: 11 },
  ),
  pat(
    'strike_ranged_basic',
    'make a ranged strike [hasAccuracyMod: with a {accSign:sign} {accAmount:int} accuracy {accLabel:bonus|penalty}] [hasMult: that deals {multWord:multWord} damage]',
    (m) => ({
      kind: 'strike',
      isMelee: false,
      isRanged: true,
      isDualStrike: false,
      strikeCount: 1,
      ...accField(m),
      ...(m.flags.hasMult ? { globalMultiplier: readMultiplier(m) } : {}),
    }),
    { priorityGroup: 'make_strike', priority: 10 },
  ),
  // --- Area, line, surface & range clauses ---
  pat(
    'strike_ranged_line',
    'make a ranged strike against everything in a {size:areaSize} , {widthFt:int} ft . wide line from you',
    (m) => ({
      kind: 'strike',
      isMelee: false,
      isRanged: true,
      isDualStrike: false,
      strikeCount: 1,
      area: {
        shape: 'line',
        size: toAreaSizeCode(strCapture(m, 'size')),
        widthFt: intCapture(m, 'widthFt'),
        selector: 'everything',
        from: 'you',
      },
    }),
    { priorityGroup: 'make_strike', priority: 12 },
  ),
  pat(
    'strike_melee_line_count',
    'make a melee strike [hasAccuracyMod: with a {accSign:sign} {accAmount:int} accuracy {accLabel:bonus|penalty}] against up to {maxTargets:int} creatures or objects in a {lengthFt:int} ft . long , {widthFt:int} ft . wide line from you',
    (m) => {
      const lengthFt = intCapture(m, 'lengthFt');
      return {
        kind: 'strike',
        isMelee: true,
        isDualStrike: false,
        strikeCount: 1,
        ...accField(m),
        area: {
          shape: 'line',
          size: lineSizeFromFeet(lengthFt),
          lengthFt,
          widthFt: intCapture(m, 'widthFt'),
          maxTargets: intCapture(m, 'maxTargets'),
          selector: 'creature_or_object',
          from: 'you',
        },
      };
    },
    { priorityGroup: 'make_strike', priority: 12 },
  ),
  pat(
    'strike_stable_surface',
    'make a melee strike [hasAccuracyMod: with a {accSign:sign} {accAmount:int} accuracy {accLabel:bonus|penalty}] against a stable surface [exclusive: and no other targets]',
    (m) => ({
      kind: 'strike',
      isMelee: true,
      isDualStrike: false,
      strikeCount: 1,
      ...accField(m),
      targetStableSurface: true,
      ...(m.flags.exclusive ? { surfaceExclusive: true } : {}),
    }),
    { priorityGroup: 'make_strike', priority: 12 },
  ),
  pat(
    'strike_targets_adjacent_during_move',
    'the strike targets all enemies adjacent to you at any point during your movement',
    () => ({
      kind: 'strike_target_area',
      area: {
        shape: 'radius',
        size: 'tiny',
        selector: 'enemies',
        from: 'you',
        adjacentDuringMovement: true,
      },
    }),
    { priorityGroup: 'strike_targets_adjacent', priority: 12 },
  ),
  pat(
    'strike_targets_surface_cone',
    'the strike targets everything supported by that surface in a {size:areaSize} {shape:areaShape} from 1 corner of the target space',
    buildSurfaceArea,
  ),
  pat(
    'strike_targets_surface_cone_it',
    'it targets everything supported by that surface in a {size:areaSize} {shape:areaShape} from 1 corner of the target space',
    buildSurfaceArea,
  ),
  pat(
    'attack_vs_enemies_adjacent_grounded',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against all enemies adjacent to you that are grounded on the same stable surface as you',
    (match) => ({
      kind: 'attack_area',
      defenses: defenseList(match),
      shape: 'radius',
      size: 'tiny',
      selector: 'enemies',
      from: 'you',
      groundedSameSurface: true,
    }),
    { priorityGroup: 'attack_vs', priority: 12 },
  ),
  pat(
    'attack_vs_enemies_area',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against all enemies {prep:in|within} a {size:areaSize} {shape:areaShape} [fromYou: from you]',
    (match) => ({
      kind: 'attack_area',
      defenses: defenseList(match),
      shape: strCapture(match, 'shape') as 'burst' | 'cone' | 'line' | 'radius',
      size: toAreaSizeCode(strCapture(match, 'size')),
      selector: 'enemies',
      ...(match.flags.fromYou ? { from: 'you' as const } : {}),
    }),
    { priorityGroup: 'attack_vs', priority: 11 },
  ),
  pat(
    'attack_vs_width_line_corner',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against everything in a {widthFt:int} ft . wide line from 1 corner of the target space',
    (match) => ({
      kind: 'attack_area',
      defenses: defenseList(match),
      shape: 'line',
      size: 'tiny',
      widthFt: intCapture(match, 'widthFt'),
      selector: 'everything',
      from: 'target_corner',
    }),
    { priorityGroup: 'attack_vs', priority: 11 },
  ),
  pat(
    'damage_dice_plus_half_power',
    '{dice:dice} damage + half power',
    (match) => ({
      kind: 'damage_formula',
      formula: { dice: parseDiceToken(strCapture(match, 'dice')), powerFactor: 0.5 },
    }),
    { priorityGroup: 'damage_per_power', priority: 6 },
  ),
  pat(
    'line_constraint_away',
    'the line must point directly away from you [hasMax: , and only {maxAdj:int} of the spaces in the line can be adjacent to you]',
    (match) => ({
      kind: 'line_direction_constraint',
      directlyAway: true,
      ...(match.flags.hasMax ? { maxAdjacentSpaces: intCapture(match, 'maxAdj') } : {}),
    }),
  ),
  pat(
    'line_constraint_max_adj',
    'only {maxAdj:int} of the spaces in the line can be adjacent to you',
    (match) => ({
      kind: 'line_direction_constraint',
      directlyAway: false,
      maxAdjacentSpaces: intCapture(match, 'maxAdj'),
    }),
  ),
  pat(
    'range_penalty_weapon_max_longshot',
    'each target must be within your maximum range limit with your weapon , and you take the normal longshot penalty for attacking a creature at long range',
    () => ({ kind: 'range_penalty', mode: 'weapon_max_and_longshot' }),
  ),
  pat(
    'range_penalty_adjacent_projectile',
    'you also still take the normal {sign:sign} {amount:int} accuracy penalty for attacking an adjacent creature with a projectile weapon',
    (match) => ({
      kind: 'range_penalty',
      mode: 'adjacent_projectile_penalty',
      amount: signedModifier(match, 'sign', 'amount'),
    }),
  ),
  pat(
    'range_penalty_reduce_longshot',
    'you reduce your longshot penalty with the strike by {amount:int} , which generally removes the penalty entirely',
    (match) => ({
      kind: 'range_penalty',
      mode: 'reduce_longshot',
      amount: intCapture(match, 'amount'),
    }),
  ),
  // --- Exertion clauses ---
  pat('exertion_only_if_hits', 'this ability only reduces your stamina if the strike hits', () => ({
    kind: 'exertion',
    condition: 'only_if_hits',
  })),
];
