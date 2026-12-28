/**
 * Maneuver brawling attacks, `functionsLike` bases (`Trip`/`Grapple`), followups,
 * throws, two-weapon rhythm, shield bashes, sweeps, and precision shot patterns
 * (Layer 3, pure). Combined into a single validated registry in `parser/clause_patterns.ts`.
 */

import type { PatternDef, PatternMatch } from '@src/compiler/pattern_dsl';
import {
  defenseList,
  effectCapture,
  intCapture,
  optStrCapture,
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

const MULT_WORD_VALUE: Readonly<Record<string, number>> = { double: 2, triple: 3, quadruple: 4 };

const optMult = (m: PatternMatch): number | undefined => {
  const w = optStrCapture(m, 'multWord');
  return w ? MULT_WORD_VALUE[w] : undefined;
};

const optAcc = (m: PatternMatch): { readonly accuracyModifier?: number } =>
  m.flags.hasAcc ? { accuracyModifier: signedModifier(m, 'accSign', 'accAmount') } : {};

const note = (id: string, template: string, tag: AnnotationTag): PatternDef<ParsedClauseItem> =>
  pat(id, template, () => ({ kind: 'clause_annotation', tag }));

const noteVal = (
  id: string,
  template: string,
  tag: AnnotationTag,
  key: string,
): PatternDef<ParsedClauseItem> =>
  pat(id, template, (m) => ({ kind: 'clause_annotation', tag, value: intCapture(m, key) }));

const noteAcc = (
  id: string,
  template: string,
  tag: AnnotationTag,
  signKey = 'sign',
  amountKey = 'amount',
): PatternDef<ParsedClauseItem> =>
  pat(id, template, (m) => ({
    kind: 'clause_annotation',
    tag,
    accuracyModifier: signedModifier(m, signKey, amountKey),
  }));

const brawlingPat = (
  id: string,
  template: string,
  targetMode: 'touch' | 'grappling' | 'grappling_medium_or_larger',
  priority: number,
): PatternDef<ParsedClauseItem> =>
  pat(
    id,
    template,
    (m) => ({
      kind: 'brawling_attack',
      defenses: defenseList(m),
      ...(m.flags.hasFreeHand ? { requiresFreeHand: true } : {}),
      targetMode,
    }),
    { priorityGroup: 'brawling_attack', priority },
  );

const critEffectPat = (id: string, prefix: string): PatternDef<ParsedClauseItem> =>
  pat(id, `${prefix} , the target {verb:is|becomes} {effect:effect} as a condition`, (m) => ({
    kind: 'target_effect',
    effect: effectCapture(m, 'effect'),
    duration: 'condition',
    requiresCrit: true,
  }));

/** Brawling, grapple, disarm, fling, followup, throw, shield bash, and precision shot patterns. */
export const MANEUVER_BRAWLING_FOLLOWUP_PATTERNS: readonly PatternDef<ParsedClauseItem>[] = [
  // --- Brawling attacks & functionsLike bases (Trip / Grapple) ---
  brawlingPat(
    'brawling_vs_touch',
    'make {art:a|an} brawling attack vs . {def1:defense} [hasFreeHand: using a free hand] against {targetDet:a|1} creature you touch',
    'touch',
    10,
  ),
  brawlingPat(
    'brawling_vs_grappling',
    'make {art:a|an} brawling attack vs . {def1:defense} [hasFreeHand: using a free hand] against {targetDet:a|1} creature you are grappling',
    'grappling',
    11,
  ),
  brawlingPat(
    'brawling_multi_def_touch',
    'make {art:a|an} brawling attack [hasFreeHand: with a free hand] against the {def1:defense} [hasDef2: and {def2:defense}] {defNoun:defense|defenses} of {count:int} creature you touch',
    'touch',
    12,
  ),
  brawlingPat(
    'brawling_grappled_size_floor',
    'make {art:a|an} brawling attack against the {def1:defense} defense of a {minSize:areaSize} or larger creature you are grappling',
    'grappling_medium_or_larger',
    12,
  ),
  pat('brawling_grappled_pair', 'you and the target are grappled by each other', () => ({
    kind: 'spatial_rider',
    rider: { kind: 'grapple' },
  })),
  note('brawling_grapple_ref', 'for details , see grappling', 'grapple_details_ref'),
  pat('brawling_grapple_control_crit', 'you also control the grapple', () => ({
    kind: 'grapple_control_on_crit',
  })),
  pat(
    'brawling_grapple_muzzle',
    '[hasExcept: except that :] the target also has a {pct:int} % failure chance with abilities that have verbal components as long as it is grappled by you',
    (m) => ({ kind: 'grapple_muzzle', failurePercent: intCapture(m, 'pct') }),
  ),
  pat(
    'brawling_pin_double_def_penalty',
    'the defense penalties the target suffers from being grappled are doubled as long as the grapple continues',
    () => ({ kind: 'grapple_pin_penalty', doublesDefensePenalties: true }),
  ),
  pat(
    'brawling_pin_escape_penalty',
    'in addition , it takes a {sign:sign} {amount:int} penalty to the escape grapple ability',
    (m) => ({ kind: 'grapple_pin_penalty', escapePenalty: signedModifier(m, 'sign', 'amount') }),
  ),
  note(
    'brawling_pin_non_stacking',
    'these penalties do not stack if you use this ability multiple times',
    'non_stacking_note',
  ),
  pat(
    'brawling_pin_escape_increase',
    'the penalty to escape grapple increases to {sign:sign} {amount:int}',
    (m) => ({
      kind: 'grapple_pin_penalty',
      escapePenalty: signedModifier(m, 'sign', 'amount'),
      isCritUpgrade: true,
    }),
  ),
  // --- Prone / unable to stand / brawling damage riders ---
  pat(
    'target_becomes_or_falls_prone',
    '[hasExcept: except that :] the target [hasAlso: also] {verb:becomes|falls} prone',
    () => ({ kind: 'target_effect', effect: 'prone', duration: 'condition' }),
    { priorityGroup: 'target_effect_state', priority: 10 },
  ),
  pat('self_falls_prone', 'then , you fall prone', () => ({
    kind: 'self_effect',
    effect: 'prone',
    duration: 'condition',
    isThen: true,
  })),
  pat(
    'target_unable_to_stand',
    '[hasExcept: except that :] the target is [hasAlso: also] [isBrief: briefly] unable to stand [hasUp: up]',
    (m) => ({ kind: 'target_unable_to_stand', isBrief: Boolean(m.flags.isBrief) }),
  ),
  pat(
    'target_also_takes_dice_power',
    '[hasExcept: except that :] the target [hasAlso: also] takes {dice:dice} damage + power',
    (m) => ({
      kind: 'target_damage_clause',
      formula: { dice: parseDiceToken(strCapture(m, 'dice')), powerFactor: 1 },
    }),
  ),
  pat(
    'damage_per_power_and_prone',
    '{dice:dice} damage plus {perDie:dice} per {perPower:int} power , and the target falls prone',
    (m) => ({
      kind: 'target_damage_clause',
      formula: {
        dice: parseDiceToken(strCapture(m, 'dice')),
        powerPerDie: {
          die: parseDiceToken(strCapture(m, 'perDie')),
          powerPer: intCapture(m, 'perPower'),
        },
      },
      alsoProne: true,
    }),
    { priorityGroup: 'damage_per_power', priority: 12 },
  ),
  pat(
    'except_strike_mult',
    'except that : the strike deals {multWord:multWord} [isWeapon: weapon] damage',
    (m) => {
      const mult = optMult(m) ?? 2;
      return {
        kind: 'strike_multiplier',
        ...(m.flags.isWeapon ? { weaponMultiplier: mult } : { globalMultiplier: mult }),
      };
    },
  ),
  // --- Body Bludgeon ---
  pat(
    'body_bludgeon_strike',
    'you can make a strike with your normal accuracy using that creature as a weapon',
    () => ({
      kind: 'strike',
      isMelee: true,
      isDualStrike: false,
      strikeCount: 1,
      weaponRequirement: 'grappling_creature',
    }),
  ),
  note(
    'body_bludgeon_treat',
    'treat the creature as a heavy weapon that deals {dice:dice} damage per size category by which the creature is above small',
    'body_bludgeon_rule',
  ),
  note(
    'body_bludgeon_carry',
    'you must also be strong enough to carry the weapon creature normally',
    'weight_limit_check',
  ),
  note(
    'body_bludgeon_self_dmg',
    'the weapon creature takes damage equal to the damage dealt by the strike , ignoring any damage increase from critical hits',
    'body_bludgeon_rule',
  ),
  // --- Fling, Knockdown, Size-Based, Disarm & Steal Weapon ---
  note(
    'fling_weight_category',
    "the target's weight category must be below the maximum weight category you can lift normally",
    'weight_limit_check',
  ),
  pat(
    'fling_if_injured',
    'if the target is injured , you fling it [upTo: up to] {feet:int} feet',
    (m) => ({
      kind: 'spatial_rider',
      rider: { kind: 'fling_feet', feet: intCapture(m, 'feet'), trigger: 'hit' },
    }),
    { priorityGroup: 'spell_fling_geometry', priority: 0 },
  ),
  pat(
    'fling_direct',
    'you fling the target [upTo: up to] {feet:int} feet',
    (m) => ({
      kind: 'spatial_rider',
      rider: { kind: 'fling_feet', feet: intCapture(m, 'feet'), trigger: 'hit' },
    }),
    { priorityGroup: 'spell_fling_geometry', priority: 0 },
  ),
  pat(
    'fling_cond_hit_def',
    "if your attack [hasResult: result] hits the target's {def1:defense} defense , you fling it [upTo: up to] {feet:int} feet",
    (m) => ({
      kind: 'spatial_rider',
      defense: toRiseDefense(strCapture(m, 'def1')),
      rider: { kind: 'fling_feet', feet: intCapture(m, 'feet'), trigger: 'hit' },
    }),
  ),
  note(
    'crit_treat_as_injured',
    'the target is affected by the debuff as if it was injured',
    'treat_as_injured_on_crit',
  ),
  pat(
    'size_based_more_than',
    'this is a size-based effect , so it does not affect creatures more than {delta:int} size {noun:category|categories} larger than you',
    (m) => ({
      kind: 'spatial_rider',
      rider: { kind: 'prone_size_based', maxSizeDelta: intCapture(m, 'delta') },
    }),
  ),
  pat(
    'size_based_at_least',
    'this is a size-based effect , so it does not affect creatures that are {delta:int} or more size {noun:category|categories} larger than you',
    (m) => ({
      kind: 'spatial_rider',
      rider: { kind: 'prone_size_based', maxSizeDelta: intCapture(m, 'delta') - 1 },
    }),
  ),
  pat(
    'cond_hit_falls_prone',
    "if your attack [hasResult: result] hits the target's {def1:defense} defense , it falls prone",
    (m) => ({
      kind: 'target_effect',
      effect: 'prone',
      duration: 'condition',
      defense: toRiseDefense(strCapture(m, 'def1')),
    }),
  ),
  pat(
    'disarm_drops_item',
    "if your attack [hasResult: result] hits the target's {def1:defense} defense , it drops {count:int} item of your choice that it is holding in a single hand",
    (m) => ({
      kind: 'spatial_rider',
      defense: toRiseDefense(strCapture(m, 'def1')),
      rider: { kind: 'disarm' },
    }),
  ),
  pat(
    'steal_weapon_grab',
    'except that : you can immediately grab a disarmed object if you have a free hand available , including a hand you used for this ability',
    () => ({ kind: 'spatial_rider', rider: { kind: 'disarm', stealWeapon: true } }),
  ),
  note(
    'steal_weapon_strike',
    'if you take a weapon in this way , you can make a strike with it',
    'steal_weapon_strike',
  ),
  // --- Target condition & critical-hit effect helpers ---
  pat(
    'target_effect_as_condition',
    'the target {verb:is|becomes} {effect:effect} as a condition',
    (m) => ({ kind: 'target_effect', effect: effectCapture(m, 'effect'), duration: 'condition' }),
    { priorityGroup: 'target_effect_state', priority: 12 },
  ),
  pat(
    'target_also_brief_effect',
    'the target is also briefly {effect:effect}',
    (m) => ({
      kind: 'target_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'brief',
    }),
    { priorityGroup: 'brief_effect_target', priority: 0 },
  ),
  critEffectPat('on_crit_target_effect_condition', 'on a critical hit'),
  critEffectPat('if_crit_target_effect_condition', 'if you get a critical hit'),
  // --- Two-weapon rhythm, shield bashes, whirlwind, wide sweep, throws ---
  pat(
    'strike_dual_two_weapons',
    'make a dual strike using {count:int} weapons',
    () => ({
      kind: 'strike',
      isMelee: false,
      isDualStrike: true,
      strikeCount: 1,
      weaponRequirement: 'two_weapons',
    }),
    { priorityGroup: 'make_strike', priority: 12 },
  ),
  pat(
    'strike_shield_bash',
    'make a melee strike [hasAcc: with a {accSign:sign} {accAmount:int} accuracy {accLabel:bonus|penalty}] [hasMult: that deals {multWord:multWord} damage] using a shield',
    (m) => ({
      kind: 'strike',
      isMelee: true,
      isDualStrike: false,
      strikeCount: 1,
      weaponRequirement: 'shield',
      ...optAcc(m),
      ...(m.flags.hasMult ? { globalMultiplier: optMult(m) } : {}),
    }),
    { priorityGroup: 'make_strike', priority: 12 },
  ),
  pat(
    'strike_targets_adjacent_enemies',
    'the {noun:strike|strikes} {verb:target|targets} all enemies adjacent to you',
    () => ({
      kind: 'strike_target_area',
      area: { shape: 'radius', size: 'tiny', selector: 'enemies', from: 'you' },
    }),
    { priorityGroup: 'strike_targets_adjacent', priority: 10 },
  ),
  pat(
    'strike_targets_everything_area',
    'the strike targets everything in a {size:areaSize} {shape:areaShape} from you',
    (m) => ({
      kind: 'strike_target_area',
      area: {
        shape: strCapture(m, 'shape') as 'burst' | 'cone' | 'line' | 'radius',
        size: toAreaSizeCode(strCapture(m, 'size')),
        selector: 'everything',
        from: 'you',
      },
    }),
  ),
  noteVal(
    'strike_sweeping_bonus',
    'the strike gains the sweeping ( {base:int} ) tag , or you gain a + {bonus:int} bonus to the sweeping value if it already had that tag',
    'sweeping_bonus',
    'bonus',
  ),
  note(
    'strike_sweeping_note',
    'this allows the strike to hit an additional target',
    'sweeping_bonus',
  ),
  pat(
    'strike_thrown_basic',
    'make a thrown strike',
    () => ({
      kind: 'strike',
      isMelee: false,
      isRanged: true,
      isDualStrike: false,
      strikeCount: 1,
      weaponRequirement: 'thrown',
    }),
    { priorityGroup: 'make_strike', priority: 11 },
  ),
  pat(
    'strike_thrown_area',
    'make a thrown strike against up to {maxTargets:int} creatures or objects in a {size:areaSize} {shape:areaShape} within {range:rangeBand} range',
    (m) => ({
      kind: 'strike',
      isMelee: false,
      isRanged: true,
      isDualStrike: false,
      strikeCount: 1,
      weaponRequirement: 'thrown',
      targetRange: toRangeBandCode(strCapture(m, 'range')),
      area: {
        shape: strCapture(m, 'shape') as 'burst' | 'cone' | 'line' | 'radius',
        size: toAreaSizeCode(strCapture(m, 'size')),
        maxTargets: intCapture(m, 'maxTargets'),
        selector: 'creature_or_object',
      },
    }),
    { priorityGroup: 'make_strike', priority: 12 },
  ),
  noteVal(
    'rebounding_throw_extra_target',
    "the strike also targets an additional creature or object within {feet:int} feet of the strike's primary target",
    'rebounding_target',
    'feet',
  ),
  noteVal(
    'ricochet_repeat_limit',
    'you can choose the same target multiple times , but not twice in a row , and no more than {max:int} times total',
    'ricochet_rule',
    'max',
  ),
  noteVal(
    'ricochet_repeat_mult',
    'choosing the same target twice means it takes double damage , and {count:int} times means it takes triple damage',
    'ricochet_rule',
    'count',
  ),
  note(
    'ricochet_catch_self',
    'if you choose yourself as {count:int} of the targets , you can catch the weapon instead of taking damage from it',
    'ricochet_rule',
  ),
  // --- Flurry followups: Quickdraw, Quickfire, Fragmentary, Deathseeking, Barrage ---
  note(
    'quickdraw_sheathe',
    'you can sheathe any [nonHeavy1: non-heavy] weapons you wield , then draw {min:int} or {max:int} [nonHeavy2: non-heavy] weapons into your free hands',
    'quickdraw_sheathe',
  ),
  pat('can_make_strike', 'then , you can make a strike', () => ({
    kind: 'strike',
    isMelee: false,
    isDualStrike: false,
    strikeCount: 1,
  })),
  pat(
    'strike_ranged_projectile',
    'make [art:a] [hasCount: {count:int}] ranged {strikeWord:strike|strikes} using [artW:a] projectile {weaponWord:weapon|weapons}',
    (m) => ({
      kind: 'strike',
      isMelee: false,
      isRanged: true,
      isDualStrike: false,
      strikeCount: m.flags.hasCount ? intCapture(m, 'count') : 1,
      weaponRequirement: 'projectile',
    }),
    { priorityGroup: 'make_strike', priority: 12 },
  ),
  noteAcc(
    'ignore_adjacent_projectile_penalty',
    'you do not suffer the normal {sign:sign} {amount:int} accuracy penalty for using a projectile weapon against a creature adjacent to you on this attack',
    'ignore_adjacent_projectile_penalty',
  ),
  pat(
    'fragmentary_penalty_mult',
    'you take a {sign:sign} {amount:int} accuracy {label:penalty|bonus} with the strike , but it deals {multWord:multWord} damage',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'fragmentary_penalty',
      accuracyModifier: signedModifier(m, 'sign', 'amount'),
      globalMultiplier: optMult(m),
    }),
  ),
  pat(
    'strike_additional',
    'make an additional strike [hasAcc: with a {accSign:sign} {accAmount:int} accuracy {accLabel:bonus|penalty}] [hasMult: that deals {multWord:multWord} damage]',
    (m) => ({
      kind: 'strike',
      isMelee: false,
      isDualStrike: false,
      strikeCount: 1,
      isAdditional: true,
      ...optAcc(m),
      ...(m.flags.hasMult ? { globalMultiplier: optMult(m) } : {}),
    }),
    { priorityGroup: 'make_strike', priority: 10 },
  ),
  note(
    'deathseeking_target',
    'the strike targets against all creatures that were injured by the first strike , and cannot target any other creatures',
    'deathseeking_target',
  ),
  noteAcc(
    'barrage_double_longshot',
    'you take a {sign:sign} {amount:int} accuracy penalty with both strikes , and any longshot penalty that applies to the strikes is doubled',
    'barrage_penalty',
  ),
  noteVal(
    'barrage_consecutive_reduce',
    'for each previous consecutive turn that you used this ability in the same location , you reduce this accuracy penalty by {amount:int}',
    'barrage_penalty',
    'amount',
  ),
  // --- Precision shots: Focusing Lunge, Arrowguide, Called Shot, Chargebreaker, Pressure Point ---
  noteVal(
    'focusing_lunge_bonus',
    'if you deal damage to {count:int} creatures in this way , you briefly become {effect:effect}',
    'focusing_lunge_bonus',
    'count',
  ),
  noteAcc(
    'arrowguide_bonus',
    'then , you briefly gain a {sign:sign} {amount:int} accuracy bonus with ranged strikes against the target',
    'arrowguide_bonus',
  ),
  pat('chargebreaker_ready', 'you ready a reactive [isMelee: melee] strike', (m) => ({
    kind: 'reactive_strike_ready',
    isMelee: Boolean(m.flags.isMelee),
  })),
  note(
    'chargebreaker_trigger',
    "the strike triggers against any enemy that you couldn't already hit with a melee strike when you used this ability , such as enemies already adjacent to you",
    'chargebreaker_rule',
  ),
  noteAcc(
    'chargebreaker_acc_bonus',
    'you gain a {sign:sign} {amount:int} accuracy {label:bonus|penalty} with the reactive strike',
    'chargebreaker_rule',
  ),
  pat(
    'called_shot_setup',
    'choose a number from {low:int} - - {high:int} , then make a strike [hasMult: that deals {multWord:multWord} damage]',
    (m) => ({
      kind: 'called_shot_setup',
      low: intCapture(m, 'low'),
      high: intCapture(m, 'high'),
      ...(m.flags.hasMult ? { globalMultiplier: optMult(m) } : {}),
    }),
  ),
  noteAcc(
    'called_shot_roll_bonus',
    'if you roll that number on your attack roll , you gain a {sign:sign} {amount:int} accuracy bonus',
    'called_shot_rule',
  ),
  note(
    'called_shot_exploding_die',
    'any die rolled as part of an attack that explodes counts for this purpose , and you use your final die result after applying any rerolls',
    'called_shot_rule',
  ),
  note(
    'called_shot_no_fixed_replace',
    "effects which would replace your attack {noun:roll|result} with a fixed value , such as a law paladin's aligned aura ability , do not apply to this strike",
    'called_shot_rule',
  ),
  pat(
    'pressure_point_def_penalty',
    "if your attack result also hits the target's {def1:defense} defense , it takes a {sign:sign} {amount:int} penalty to all defenses as a condition",
    (m) => ({
      kind: 'clause_annotation',
      tag: 'defense_penalty_hit',
      defense: toRiseDefense(strCapture(m, 'def1')),
      accuracyModifier: signedModifier(m, 'sign', 'amount'),
    }),
  ),
  noteVal(
    'pressure_point_max_stacks',
    'a creature can have up to {max:int} instances of this condition on it at once , and the penalty from each instance stacks',
    'pressure_point_rule',
    'max',
  ),
  noteVal(
    'pressure_point_per_turn',
    'any individual creature can only gain {perTurn:int} instance of this condition per turn , even if multiple creatures use this ability on it',
    'pressure_point_rule',
    'perTurn',
  ),
];
