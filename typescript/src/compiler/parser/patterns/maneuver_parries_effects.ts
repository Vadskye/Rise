/**
 * Maneuver boilerplate constants, effect macro applications (brief/condition/secondary
 * defense checks), parry stances, and retaliate clause patterns (Layer 3, pure).
 * Combined into a single validated registry in `parser/clause_patterns.ts`.
 */

import type { PatternDef } from '@src/compiler/pattern_dsl';
import {
  effectCapture,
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

const note = (id: string, template: string, tag: AnnotationTag): PatternDef<ParsedClauseItem> =>
  pat(id, template, () => ({ kind: 'clause_annotation', tag }));

const MULT_WORDS: Readonly<Record<string, number>> = { double: 2, triple: 3, quadruple: 4 };

/** Constant riders, effect macros, secondary checks, parry, and retaliate patterns. */
export const MANEUVER_PARRY_EFFECT_PATTERNS: readonly PatternDef<ParsedClauseItem>[] = [
  // --- Normalized `abilities/constants.ts` riders not matched by raw constants_match.ts ---
  pat('const_crit_becomes_condition', 'the brief effect becomes a condition', () => ({
    kind: 'boilerplate_constant',
    key: 'CRIT_BECOMES_CONDITION',
  })),
  pat('const_brief_prone', 'the target briefly cannot stand up from prone', () => ({
    kind: 'boilerplate_constant',
    key: 'BRIEF_PRONE',
  })),
  pat('const_brief_cooldown', "you briefly can't use this ability again", () => ({
    kind: 'boilerplate_constant',
    key: 'BRIEF_COOLDOWN',
  })),
  pat(
    'const_minor_stamina',
    'you can spend 1 stamina to use this ability as a minor action',
    () => ({
      kind: 'boilerplate_constant',
      key: 'MINOR_STAMINA',
    }),
  ),
  pat(
    'const_barrier_cooldown',
    'you briefly cannot use this ability or any other barrier ability',
    () => ({
      kind: 'boilerplate_constant',
      key: 'BARRIER_COOLDOWN',
    }),
  ),
  // --- Area attacks vs. adjacent enemies / creatures in cone / up to N in range ---
  pat(
    'attack_vs_enemies_adjacent',
    'make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against all enemies adjacent to you',
    (m) => ({
      kind: 'attack_area',
      defenses: [
        toRiseDefense(strCapture(m, 'def1')),
        ...(optStrCapture(m, 'def2') ? [toRiseDefense(strCapture(m, 'def2'))] : []),
      ],
      shape: 'radius',
      size: 'tiny',
      selector: 'enemies',
      from: 'you',
    }),
    { priorityGroup: 'attack_vs', priority: 11 },
  ),
  pat(
    'attack_vs_creatures_area',
    'make an attack vs . {def1:defense} against all creatures in a {size:areaSize} {shape:areaShape} from you',
    (m) => ({
      kind: 'attack_area',
      defenses: [toRiseDefense(strCapture(m, 'def1'))],
      shape: strCapture(m, 'shape') as 'burst' | 'cone' | 'line' | 'radius',
      size: toAreaSizeCode(strCapture(m, 'size')),
      selector: 'everything',
      from: 'you',
    }),
    { priorityGroup: 'attack_vs', priority: 11 },
  ),
  pat(
    'attack_vs_up_to_creatures_range',
    'make an attack vs . {def1:defense} against up to {count:int} creatures in {range:rangeBand} range',
    (m) => ({
      kind: 'attack_single',
      defenses: [toRiseDefense(strCapture(m, 'def1'))],
      range: toRangeBandCode(strCapture(m, 'range')),
    }),
    { priorityGroup: 'attack_vs', priority: 11 },
  ),
  // --- Brief / condition effect macros across ENGINE_EFFECT_IDS ---
  pat(
    'target_brief_effect_by_you',
    'the target is [hasAlso: also] briefly {effect:effect} {prep:by|of} you',
    (m) => ({
      kind: 'target_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'brief',
    }),
    { priorityGroup: 'brief_effect_target', priority: 10 },
  ),
  pat(
    'target_condition_effect_by_you',
    'the target {verb:is|becomes} [hasAlso: also] {effect:effect} {prep:by|of} you as a condition',
    (m) => ({
      kind: 'target_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'condition',
    }),
    { priorityGroup: 'target_effect_state', priority: 14 },
  ),
  pat(
    'target_condition_effect_instead',
    'if it is injured , it is {effect:effect} as a condition instead',
    (m) => ({
      kind: 'target_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'condition',
    }),
    { priorityGroup: 'target_injured_condition', priority: 10 },
  ),
  pat(
    'target_injured_condition_it',
    'if it is injured , it {verb:is|becomes} [hasAlso: also] {effect:effect} [hasBy: {prep:by|of} you] as a condition',
    (m) => ({
      kind: 'target_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'condition',
    }),
    { priorityGroup: 'target_injured_condition', priority: 0 },
  ),
  pat(
    'target_injured_condition_target',
    'if the target is injured , it [hasAlso: also] {verb:is|becomes} {effect:effect} [hasBy: {prep:by|of} you] as a condition',
    (m) => ({
      kind: 'target_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'condition',
    }),
  ),
  // Tolerates missing verb typo in Herald of War: Challenge+ ("it also goaded as a condition").
  pat(
    'target_injured_condition_effect_no_verb',
    'if the target is injured , it also {effect:effect} as a condition',
    (m) => ({
      kind: 'target_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'condition',
    }),
  ),
  pat(
    'target_no_metal_armor_condition',
    'if the target is not wearing metal body armor , it becomes {effect:effect} as a condition',
    (m) => ({
      kind: 'target_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'condition',
    }),
  ),
  pat(
    'target_treats_you_invisible_brief',
    'the target briefly treats you as being invisible',
    () => ({
      kind: 'target_effect',
      effect: 'invisible',
      duration: 'brief',
    }),
  ),
  pat(
    'target_treats_you_if_invisible_brief',
    'the target briefly treats you as if you were invisible',
    () => ({
      kind: 'target_effect',
      effect: 'invisible',
      duration: 'brief',
    }),
  ),
  pat('you_and_target_brief_effect', 'you and the target are briefly {effect:effect}', (m) => ({
    kind: 'target_effect',
    effect: effectCapture(m, 'effect'),
    duration: 'brief',
  })),
  // --- Secondary defense checks (including `becomes`, `by you`, dual defenses/effects, typos) ---
  pat(
    'secondary_hit_effect_becomes',
    "if your attack [hasResult: result] [hasAlso: also] hits the target's {def1:defense} defense , it becomes [isBrief: briefly] {effect:effect} [hasBy: {prep:by|of} you] [asCondition: as a condition]",
    (m) => ({
      kind: 'secondary_hit_effect',
      defense: toRiseDefense(strCapture(m, 'def1')),
      effect: effectCapture(m, 'effect'),
      isBrief: Boolean(m.flags.isBrief),
      asCondition: Boolean(m.flags.asCondition),
    }),
    { priorityGroup: 'secondary_hit_effect_becomes', priority: 0 },
  ),
  pat(
    'secondary_hit_effect_is_by_you',
    "if your attack [hasResult: result] [hasAlso: also] hits the target's {def1:defense} defense , it is [isBrief: briefly] {effect:effect} {prep:by|of} you [asCondition: as a condition]",
    (m) => ({
      kind: 'secondary_hit_effect',
      defense: toRiseDefense(strCapture(m, 'def1')),
      effect: effectCapture(m, 'effect'),
      isBrief: Boolean(m.flags.isBrief),
      asCondition: Boolean(m.flags.asCondition),
    }),
    { priorityGroup: 'secondary_hit_effect', priority: 10 },
  ),
  // Tolerates typo "reuslt" in Brute Force: Heavy Hitter.
  pat(
    'secondary_hit_effect_reuslt_typo',
    "if your attack reuslt hits the target's {def1:defense} defense , it is [isBrief: briefly] {effect:effect}",
    (m) => ({
      kind: 'secondary_hit_effect',
      defense: toRiseDefense(strCapture(m, 'def1')),
      effect: effectCapture(m, 'effect'),
      isBrief: Boolean(m.flags.isBrief),
      asCondition: false,
    }),
  ),
  pat(
    'secondary_hit_effect_dual_def',
    "if your attack result hits the target's {def1:defense} and {def2:defense} defenses , it becomes {effect:effect} as a condition",
    (m) => ({
      kind: 'secondary_hit_effect_multi',
      defenses: [toRiseDefense(strCapture(m, 'def1')), toRiseDefense(strCapture(m, 'def2'))],
      effect: effectCapture(m, 'effect'),
      duration: 'condition',
    }),
  ),
  pat(
    'secondary_hit_effect_dual_condition',
    "if your attack result hits the target's {def1:defense} defense , it becomes {eff1:effect} and {eff2:effect} as a single condition",
    (m) => ({
      kind: 'target_effect_pair',
      effects: [effectCapture(m, 'eff1'), effectCapture(m, 'eff2')],
      duration: 'condition',
      defense: toRiseDefense(strCapture(m, 'def1')),
    }),
    { priorityGroup: 'secondary_hit_effect_becomes', priority: 10 },
  ),
  pat(
    'secondary_hit_invisible_condition',
    "if your attack hits the target's {def1:defense} defense , it treats you as being invisible as a condition",
    (m) => ({
      kind: 'secondary_hit_effect',
      defense: toRiseDefense(strCapture(m, 'def1')),
      effect: 'invisible',
      isBrief: false,
      asCondition: true,
    }),
  ),
  pat(
    'all_strikes_hit_def_brief_effect',
    "if all {count:int} strikes deal damage and also hit the target's {def1:defense} defense , it is briefly {effect:effect}",
    (m) => ({
      kind: 'secondary_hit_effect',
      defense: toRiseDefense(strCapture(m, 'def1')),
      effect: effectCapture(m, 'effect'),
      isBrief: true,
      asCondition: false,
    }),
  ),
  pat(
    'either_strike_hit_def_invisible',
    "if either strike hits and its attack result also hits the target's {def1:defense} defense , the target briefly treats you as invisible",
    (m) => ({
      kind: 'secondary_hit_effect',
      defense: toRiseDefense(strCapture(m, 'def1')),
      effect: 'invisible',
      isBrief: true,
      asCondition: false,
    }),
  ),
  // --- Deafening Shout damage + effect combos ---
  pat(
    'damage_half_power_and_brief_effect',
    '{dice:dice} damage + half power , and the target is briefly {effect:effect}',
    (m) => ({
      kind: 'damage_and_effect',
      formula: { dice: parseDiceToken(strCapture(m, 'dice')), powerFactor: 0.5 },
      effect: effectCapture(m, 'effect'),
      duration: 'brief',
    }),
    { priorityGroup: 'damage_dice_half_power', priority: 10 },
  ),
  pat(
    'mult_damage_and_becomes_condition',
    '{multWord:multWord} damage , and the brief effect becomes a condition',
    (m) => ({
      kind: 'damage_and_effect',
      globalMultiplier: MULT_WORDS[strCapture(m, 'multWord')],
      becomesCondition: true,
    }),
  ),
  pat(
    'mult_damage_and_brief_effect',
    '{multWord:multWord} damage , and the target is briefly {effect:effect}',
    (m) => ({
      kind: 'damage_and_effect',
      globalMultiplier: MULT_WORDS[strCapture(m, 'multWord')],
      effect: effectCapture(m, 'effect'),
      duration: 'brief',
    }),
  ),
  // --- Self effects (post-strike, choice, dual, become) ---
  pat(
    'after_strike_brief_effect_self',
    'after making the strike , you are briefly {effect:effect}',
    (m) => ({
      kind: 'brief_effect_self',
      effect: effectCapture(m, 'effect'),
      isThen: true,
    }),
  ),
  pat(
    'after_strike_choose_brief_effect_pair',
    'after making the strike , you can choose to either be briefly {eff1:effect} or briefly {eff2:effect}',
    (m) => ({
      kind: 'self_effect_pair',
      effects: [effectCapture(m, 'eff1'), effectCapture(m, 'eff2')],
      duration: 'brief',
      isChoice: true,
      isThen: true,
    }),
  ),
  pat(
    'choose_brief_effect_pair',
    'you can choose to either be briefly {eff1:effect} or briefly {eff2:effect}',
    (m) => ({
      kind: 'self_effect_pair',
      effects: [effectCapture(m, 'eff1'), effectCapture(m, 'eff2')],
      duration: 'brief',
      isChoice: true,
      isThen: true,
    }),
  ),
  pat(
    'brief_effect_self_dual',
    'you are briefly {eff1:effect} and {eff2:effect}',
    (m) => ({
      kind: 'self_effect_pair',
      effects: [effectCapture(m, 'eff1'), effectCapture(m, 'eff2')],
      duration: 'brief',
      isThen: true,
    }),
    { priorityGroup: 'brief_effect_self', priority: 10 },
  ),
  pat('self_become_brief_effect', 'you become briefly {effect:effect}', (m) => ({
    kind: 'brief_effect_self',
    effect: effectCapture(m, 'effect'),
    isThen: true,
  })),
  // --- Secondary target comparisons (Inspire Awe / Erupting Bonedrum) ---
  note(
    'secondary_target_compare_radius',
    'compare your attack result to the {def1:defense} defense of {scope1:each|all} [hasOther: other] {scope2:enemy|enemies} [hasExclude: other than the target of that strike] within a {size:areaSize} {shape:areaShape} {prep:from|of} the target [hasOfYour: of your strike]',
    'secondary_target_compare',
  ),
  note(
    'secondary_target_brief_effect',
    'on a hit , each secondary target is briefly {effect:effect} [hasBy: by you]',
    'secondary_target_effect',
  ),
  note(
    'secondary_target_strike_damage',
    'on a hit against a secondary target , you deal damage equal to the damage you dealt with the strike , ignoring any damage increase from critical hits with the strike',
    'secondary_target_damage',
  ),
  // --- Target & self defense/accuracy penalties ---
  pat(
    'target_brief_def_penalty',
    'the target briefly takes a {sign:sign} {amount:int} penalty to its {def1:defense} defense',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'target_defense_penalty',
      defense: toRiseDefense(strCapture(m, 'def1')),
      value: signedModifier(m, 'sign', 'amount'),
    }),
  ),
  pat(
    'target_also_brief_acc_penalty_others',
    'the target also briefly takes a {sign:sign} {amount:int} accuracy penalty against creatures other than you',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'target_accuracy_penalty',
      value: signedModifier(m, 'sign', 'amount'),
    }),
  ),
  pat(
    'self_after_strike_def_penalty',
    'after making the strike , you briefly take a {sign:sign} {amount:int} penalty to your {def1:defense} defense',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'self_defense_penalty',
      defense: toRiseDefense(strCapture(m, 'def1')),
      value: signedModifier(m, 'sign', 'amount'),
    }),
  ),
  pat(
    'self_after_strike_all_def_penalty',
    'after making the strike , you briefly take a {sign:sign} {amount:int} penalty to all [nonArmor: non-armor] defenses [againstTarget: against each target of {det:the|either} strike]',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'self_defense_penalty',
      value: signedModifier(m, 'sign', 'amount'),
    }),
  ),
  pat(
    'self_after_ability_all_def_penalty',
    'after using this ability , you briefly take a {sign:sign} {amount:int} penalty to all defenses',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'self_defense_penalty',
      value: signedModifier(m, 'sign', 'amount'),
    }),
  ),
  pat(
    'self_however_acc_def_penalty',
    'however , you briefly take a {sign:sign} {amount:int} penalty to your accuracy and defenses after making the strike',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'self_defense_penalty',
      value: signedModifier(m, 'sign', 'amount'),
    }),
  ),
  // --- Parry stances & Redirecting / Reflective / Flamboyant Parry ---
  pat(
    'parry_sustain_braced_shielded',
    'whenever you use or sustain this maneuver , if you are wielding a melee weapon , you are briefly {eff1:effect} and {eff2:effect}',
    (m) => ({
      kind: 'parry_sustain_buff',
      effects: [effectCapture(m, 'eff1'), effectCapture(m, 'eff2')],
    }),
  ),
  note('choose_creature_you_can_see', 'choose a creature you can see', 'choose_target_note'),
  note(
    'except_choose_creature_you_can_see',
    'except that : when you use this ability , choose a creature you can see',
    'choose_target_note',
  ),
  pat(
    'retaliate_miss_effect_condition',
    'until your next turn , whenever that creature misses you with a melee strike , it becomes {effect:effect} as a condition',
    () => ({
      kind: 'retaliate_clause',
      trigger: 'onMissAgainstSelf',
      isMagical: false,
    }),
  ),
  pat(
    'retaliate_miss_redirect_melee',
    'until your next turn , whenever that creature misses with a melee strike , it treats itself as a target of that strike in addition to any other targets',
    () => ({
      kind: 'retaliate_clause',
      trigger: 'onMissAgainstSelf',
      isMagical: false,
      redirectScope: 'melee_strike',
    }),
  ),
  pat(
    'retaliate_miss_redirect_targeted',
    'until your next turn , whenever that creature misses you with a targeted attack , it treats itself as a target of that attack in addition to any other targets',
    () => ({
      kind: 'retaliate_clause',
      trigger: 'onMissAgainstSelf',
      isMagical: false,
      redirectScope: 'targeted_attack',
    }),
  ),
  note(
    'redirect_no_reduce',
    'it cannot choose to reduce its accuracy or damage against itself',
    'redirect_no_reduce_note',
  ),
  pat(
    'retaliate_miss_def_penalty',
    'until your next turn , whenever that creature misses you with a melee strike , it takes a {sign:sign} {amount:int} penalty to its {def1:defense} defense',
    (m) => ({
      kind: 'retaliate_clause',
      trigger: 'onMissAgainstSelf',
      defenses: [toRiseDefense(strCapture(m, 'def1'))],
      isMagical: false,
    }),
  ),
  note(
    'retaliate_bonus_non_stacking',
    'as normal , this bonus does not stack with itself , even if the same creature misses you with multiple melee attacks',
    'non_stacking_note',
  ),
  // --- Retaliate counters (Counterstrike / Counter Sweep / Counter Flurry / Punish Inattention) ---
  pat(
    'retaliate_counterstrike_acc',
    'until your next turn , {condWord:if|whenever} {subj:that|a} creature [tries: tries to] {verb:attack|attacks} you , you immediately make a melee strike with a {sign:sign} {amount:int} accuracy {label:bonus|penalty} against them as a reactive attack if possible',
    () => ({
      kind: 'retaliate_clause',
      trigger: 'onAttacked',
      isMagical: false,
    }),
  ),
  pat(
    'retaliate_counter_flurry',
    'until your next turn , if that creature attacks you , you immediately make {count:int} melee strikes against them as a reactive attack if possible',
    () => ({
      kind: 'retaliate_clause',
      trigger: 'onAttacked',
      isMagical: false,
    }),
  ),
  pat(
    'retaliate_punish_inattention',
    'until your next turn , if that creature takes a standard action that does not attack you , you immediately make a melee strike with a {sign:sign} {amount:int} accuracy {label:bonus|penalty} against them as a reactive attack if possible',
    () => ({
      kind: 'retaliate_clause',
      trigger: 'onAttacked',
      isMagical: false,
    }),
  ),
  note(
    'retaliate_resolves_before_attack',
    "{det:this|these} {noun:attack|attacks} {verb:resolves|resolve} before the creature's attack , so if you incapacitate it with {strikeDet:the|either} strike , its attack does not affect you",
    'retaliate_timing_note',
  ),
  note(
    'retaliate_resolves_before_action',
    "this attack resolves before the creature's action , so if you incapacitate it with the strike , its action fails",
    'retaliate_timing_note',
  ),
  note(
    'retaliate_once_attack_that',
    'you can only attack that creature once in this way , even if it attacks you multiple times',
    'retaliate_limit_note',
  ),
  note(
    'retaliate_once_attack_any',
    'you can only attack any individual creature once in this way , even if it attacks you multiple times',
    'retaliate_limit_note',
  ),
  note(
    'retaliate_once_attack_actions',
    'you can only attack that creature once in this way , even if it takes multiple standard actions',
    'retaliate_limit_note',
  ),
  note(
    'retaliate_once_respond',
    'you can only respond once in this way , even if the creature attacks you multiple times',
    'retaliate_limit_note',
  ),
];
