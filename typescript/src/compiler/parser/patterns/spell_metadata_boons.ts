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
  type SpellUnmodeledDomainKind,
} from '@src/compiler/parser/patterns/shared';
import { DicePool } from '@src/core_mechanics/dice_pool';

const MB_SIMPLE: readonly (readonly [string, string, ParsedClauseItem])[] = [
  [
    'spell_mb_choose_something_range',
    'in addition , choose something within {range:rangeBand} range',
    { kind: 'unmodeled_domain', domain: 'non_combat_utility' },
  ],
  [
    'spell_mb_blinding_sun',
    'when you cast this spell , brilliant illumination briefly fills a {dist:int} foot radius around you',
    { kind: 'zone_barrier_spec', barrierKind: 'zone' },
  ],
  [
    'spell_mb_blessing_immune_slowed',
    'each target is immune to being slowed',
    { kind: 'unmodeled_domain', domain: 'modifier_rule' },
  ],
  [
    'spell_mb_blessing_recovery',
    'whenever each target finishes a long rest , it removes an additional vital wound',
    { kind: 'unmodeled_domain', domain: 'non_combat_utility' },
  ],
  [
    'spell_mb_blessing_proficiency',
    'each target becomes proficient with all armor and non-exotic weapons',
    { kind: 'unmodeled_domain', domain: 'modifier_rule' },
  ],
  [
    'spell_mb_blessing_precision_reroll',
    'whenever a target misses with an attack , it can choose to reroll that attack and keep the higher result',
    { kind: 'unmodeled_domain', domain: 'modifier_rule' },
  ],
  [
    'spell_mb_blessing_dismiss_creature',
    'if it hits or critically hits with the reroll , this ability is dismissed for that creature',
    { kind: 'sustain_trigger_spec', phase: 'on_attack_roll', dismissOnUse: true },
  ],
  [
    'spell_mb_next_turn_protect_radius',
    'during your next turn , you can spend a standard action to protect you and all allies within a {size:areaSize} radius',
    { kind: 'ally_boon_target', targetScope: 'ally' },
  ],
  [
    'spell_mb_each_half_damage_all',
    'each target briefly takes half damage from all sources',
    { kind: 'unmodeled_domain', domain: 'damage_reduction' },
  ],
  [
    'spell_mb_next_turn_choose_allies',
    'during your next turn , you can spend a standard action to choose {count:int} allies within {range:rangeBand} range',
    { kind: 'ally_boon_target', targetScope: 'ally' },
  ],
  [
    'spell_mb_same_choice_each_target',
    'you must make the same choice for each target',
    { kind: 'unmodeled_domain', domain: 'modifier_rule' },
  ],
  [
    'spell_mb_resistant_poisons',
    'each target is resistant to poisons',
    { kind: 'unmodeled_domain', domain: 'modifier_rule' },
  ],
  [
    'spell_mb_auto_poison_success',
    'in addition , at the end of its turn , it automatically gains {n:int} success to resist an active poison affecting it',
    { kind: 'poison_spec', removeSuccesses: 1 },
  ],
  [
    'spell_mb_perseverance_remove_cond',
    'whenever each target would gain a condition , that condition is automatically removed , and this ability is dismissed for that creature',
    {
      kind: 'cleanse_clause',
      count: 1,
      targetScope: 'ally',
      isConditional: true,
      cleanseMode: 'prevent_next_condition',
    },
  ],
  [
    'spell_mb_cleanse_stamina_cost',
    'each ally that removes a condition in this way reduces its stamina by {n:int}',
    { kind: 'unmodeled_domain', domain: 'resource_economy' },
  ],
  [
    'spell_mb_choose_physical_attr',
    'when you cast this spell , choose a physical attribute : strength , dexterity , or constitution',
    { kind: 'unmodeled_domain', domain: 'modifier_rule' },
  ],
  [
    'spell_mb_never_unaware',
    '{subj:you|each} {verb:are|target} [is: is] never unaware or partially unaware',
    { kind: 'unmodeled_domain', domain: 'modifier_rule' },
  ],
  [
    'spell_mb_renewal_stamina',
    'whenever it does , it reduces its stamina by {n:int}',
    { kind: 'unmodeled_domain', domain: 'resource_economy' },
  ],
  [
    'spell_mb_negate_vital_wound',
    'whenever each target would gain a vital wound , that vital wound is automatically negated',
    { kind: 'unmodeled_domain', domain: 'damage_reduction' },
  ],
  [
    'spell_mb_dismiss_after_negate_vital',
    'after negating a vital wound for a creature in this way , this ability is dismissed for that creature',
    { kind: 'sustain_trigger_spec', phase: 'on_attack_roll', dismissOnUse: true },
  ],
  [
    'spell_mb_close_eyes_strike',
    'close your eyes and make a strike',
    { kind: 'strike', isMelee: false, isDualStrike: false, strikeCount: 1 },
  ],
  [
    'spell_mb_reveal_prof_nonexotic',
    'you become proficient with all armor and non-exotic manufactured weapons',
    { kind: 'unmodeled_domain', domain: 'modifier_rule' },
  ],
  [
    'spell_mb_reveal_prof_all',
    'you become proficient with all armor and weapons , including exotic weapons and improvised weapons',
    { kind: 'unmodeled_domain', domain: 'modifier_rule' },
  ],
  [
    'spell_mb_learn_from_failure',
    'each target that missed an enemy with an attack since your last turn becomes briefly focused',
    { kind: 'ally_boon_target', targetScope: 'ally', effects: ['focused'], duration: 'brief' },
  ],
  [
    'spell_mb_activate_free_action',
    'you can activate this ability as a free action',
    { kind: 'sustain_trigger_spec', phase: 'on_sustain' },
  ],
  [
    'spell_mb_precog_def_immune',
    'when you do , your attunement to this effect ends and you become briefly immune to being dazed , unaware , and partially unaware',
    { kind: 'sustain_trigger_spec', phase: 'on_attack_roll', dismissOnUse: true },
  ],
  [
    'spell_mb_precog_def_auto',
    'if you would be attacked while you are partially or fully unaware of the attack , this effect automatically activates , protecting you from the triggering attack',
    { kind: 'sustain_trigger_spec', phase: 'on_attack_roll' },
  ],
  [
    'spell_mb_auto_succeed_unattended',
    'this attack automatically succeeds against unattended objects',
    { kind: 'unmodeled_domain', domain: 'modifier_rule' },
  ],
  [
    'spell_mb_target_becomes_exposed',
    'the target also becomes exposed',
    { kind: 'target_effect', effect: 'exposed', duration: 'condition' },
  ],
  [
    'spell_mb_field_of_visions',
    'you create a field of hallucinatory visions in a {size:areaSize} radius zone within {range:rangeBand} range',
    { kind: 'zone_barrier_spec', barrierKind: 'zone' },
  ],
  [
    'spell_mb_reduce_stamina',
    'you reduce your stamina by {n:int}',
    { kind: 'unmodeled_domain', domain: 'resource_economy' },
  ],
  [
    'spell_mb_when_do_attack_armor_target',
    'when you do , make an attack vs . {def1:defense} against the target',
    { kind: 'attack_single', defenses: ['armor_defense'], range: 'medium' },
  ],
  [
    'spell_mb_fling_extra_half',
    'if you fling a {size:areaSize} object , you deal extra damage equal to half your power',
    { kind: 'unmodeled_domain', domain: 'modifier_rule' },
  ],
  [
    'spell_mb_fling_extra_dice',
    'if you fling a {size:areaSize} object , you deal {dice:dice} extra damage',
    { kind: 'unmodeled_domain', domain: 'modifier_rule' },
  ],
  [
    'spell_mb_mental_reload',
    'you can reload projectile weapons without requiring any free hands',
    { kind: 'unmodeled_domain', domain: 'modifier_rule' },
  ],
  [
    'spell_mb_briefly_build_energy',
    'you briefly build up energy',
    { kind: 'unmodeled_domain', domain: 'modifier_rule' },
  ],
  [
    'spell_mb_kinetic_charge_gain',
    'whenever you take damage during that time , you gain a kinetic charge',
    { kind: 'unmodeled_domain', domain: 'resource_economy' },
  ],
  [
    'spell_mb_kinetic_discharge_attack',
    'when that effect ends , make a reactive attack vs . {def1:defense} against all enemies in a {size:areaSize} radius from you',
    { kind: 'reactive_attack', defenses: ['brawn'] },
  ],
  [
    'spell_mb_kinetic_charge_area',
    'if you built up {n:int} or more kinetic charges , the area increases to a {size:areaSize} radius',
    { kind: 'unmodeled_domain', domain: 'modifier_rule' },
  ],
  [
    'spell_mb_blastwave_double_dist',
    'this fling distance is doubled if the target is {size:areaSize} or smaller',
    { kind: 'unmodeled_domain', domain: 'modifier_rule' },
  ],
  [
    'spell_mb_mind_shove_push',
    'you push {subj:each|the} target up to {dist:int} feet',
    { kind: 'unmodeled_domain', domain: 'modifier_rule' },
  ],
  [
    'spell_mb_mind_shove_max_dist',
    'the maximum push distance increases to {dist:int} feet',
    { kind: 'unmodeled_domain', domain: 'modifier_rule' },
  ],
  [
    'spell_mb_mind_fling_unsteady',
    'if you leave the target midair , it is normally unsteady until it lands',
    { kind: 'unmodeled_domain', domain: 'modifier_rule' },
  ],
  [
    'spell_mb_kinetic_redirection',
    'in addition , whenever a creature misses you with a melee strike during that effect , it treats itself as a target of that strike in addition to any other targets',
    {
      kind: 'retaliate_clause',
      trigger: 'onMissAgainstSelf',
      isMagical: true,
      redirectScope: 'melee_strike',
    },
  ],
  [
    'spell_mb_mind_arrow_strike',
    'make a magical strike using an arrow as if you were shooting it from a longbow',
    { kind: 'strike', isMelee: false, isRanged: true, isDualStrike: false, strikeCount: 1 },
  ],
  [
    'spell_mb_repulsion_create',
    'when you cast this spell , you create a repulsive field in a {size:areaSize} radius zone from your location',
    { kind: 'zone_barrier_spec', barrierKind: 'zone' },
  ],
  [
    'spell_mb_repulsion_trigger',
    "whenever an enemy makes physical contact with the spell's area , you make a reactive attack vs . {def1:defense} against it",
    { kind: 'reactive_attack', defenses: ['brawn'] },
  ],
  [
    'spell_mb_target_impeded',
    'the target is impeded as a condition',
    { kind: 'target_effect', effect: 'slowed', duration: 'condition' },
  ],
  [
    'spell_mb_impedance_slowed_range',
    'while it is within {range:rangeBand} range of you , it is slowed',
    { kind: 'unmodeled_domain', domain: 'modifier_rule' },
  ],
  [
    'spell_mb_impedance_range_inc',
    'the impedance range increases to {range:rangeBand} range',
    { kind: 'unmodeled_domain', domain: 'modifier_rule' },
  ],
  [
    'spell_mb_boulder_heave_create',
    'when you cast this spell , you create a boulder in midair above your space and choose a target within {range:rangeBand} range',
    { kind: 'hazard_repeat_spec', mode: 'delayed_form' },
  ],
  [
    'spell_mb_boulder_heave_attack',
    'at the start of your next turn , if that target is still within {range:rangeBand} range , make a reactive attack vs . {def1:defense} against it',
    { kind: 'reactive_attack', defenses: ['armor_defense'] },
  ],
  [
    'spell_mb_meteor_zone',
    'when you cast this spell , you choose a {size:areaSize} radius , {ht:int} foot tall cylinder-shaped zone within {range:rangeBand} range',
    { kind: 'hazard_repeat_spec', mode: 'delayed_form' },
  ],
  [
    'spell_mb_meteor_crash',
    'at the start of your next turn , the meteor crashes into the ground , and you make a reactive attack vs . {def1:defense} and {def2:defense} against everything in a {size:areaSize} radius of your chosen location',
    { kind: 'reactive_attack', defenses: ['armor_defense', 'reflex'] },
  ],
  [
    'spell_mb_stoneward_prereq',
    'you must be grounded on stone to cast or sustain this spell',
    { kind: 'casting_meta', environmentalPrereq: 'grounded on stone' },
  ],
  [
    'spell_mb_speed_briefly_halved',
    'however , your speed is also briefly halved',
    { kind: 'unmodeled_domain', domain: 'modifier_rule' },
  ],
  [
    'spell_mb_earth_shakes_zone',
    'the earth shakes in a {size:areaSize} radius zone from your location',
    { kind: 'zone_barrier_spec', barrierKind: 'zone' },
  ],
  [
    'spell_mb_swallowed_cond',
    'if the target was already slowed by this ability , it is also swallowed by the earth as a condition',
    { kind: 'unmodeled_domain', domain: 'modifier_rule' },
  ],
  [
    'spell_mb_gravity_well',
    'you create an area of intense gravity in a {size:areaSize} radius zone within {range:rangeBand} range',
    { kind: 'zone_barrier_spec', barrierKind: 'zone' },
  ],
  [
    'spell_mb_earthglide_no_breathe',
    'this does not allow you to breathe while inside the earth [orStone: or stone] , so your ability to traverse long distances may be limited',
    { kind: 'unmodeled_domain', domain: 'movement_mode' },
  ],
  [
    'spell_mb_volcano_create',
    'you create a volcano at a grounded location within {range:rangeBand} range',
    { kind: 'zone_barrier_spec', barrierKind: 'zone' },
  ],
  [
    'spell_mb_tremor_sense_gain',
    'you gain {kind:tremorsense|tremorsight} with a {dist:int} foot range , allowing you to {verb:sense|see} your surroundings without light',
    { kind: 'unmodeled_domain', domain: 'non_combat_utility' },
  ],
  [
    'spell_mb_tremor_sense_inc',
    'if you already have {kind:tremorsense|tremorsight} , the range of your {kind2:tremorsense|tremorsight} increases by {dist:int} feet',
    { kind: 'unmodeled_domain', domain: 'non_combat_utility' },
  ],
  [
    'spell_mb_earthen_shield_choose',
    'choose up to {n:int} grounded creatures from among yourself and your allies within {range:rangeBand} range',
    { kind: 'ally_boon_target', targetScope: 'ally' },
  ],
  [
    'spell_mb_suppress_item_all',
    'all magical properties the target has are suppressed',
    { kind: 'unmodeled_domain', domain: 'dispel_suppress' },
  ],
];
void (null as SpellUnmodeledDomainKind | null);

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

  pat(
    'spell_mb_animated_weapon',
    'make a magical melee strike using {n:int} weapon you hold in a single hand',
    () => ({ kind: 'strike', isMelee: true, isDualStrike: false, strikeCount: 1 }),
    { priorityGroup: 'make_typed_melee_strike', priority: 12 },
  ),

  // --- Non-Sphere rank 8/9 damage scaling (`6d6 damage plus 1d6 per power`) ---
  pat(
    'damage_dice_plus_per_single_power',
    '{dice:dice} damage plus {perDie:dice} per power [extraMult: , and any extra damage is {multWord:doubled|tripled|quadrupled}]',
    (m) => ({
      kind: 'damage_formula',
      formula: {
        dice: parseDiceToken(strCapture(m, 'dice')),
        powerPerDie: {
          die: parseDiceToken(strCapture(m, 'perDie')),
          powerPer: 1,
        },
        ...(m.flags.extraMult ? { doubleExtraDamage: true } : {}),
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

  // --- Worker B patterns (compact table + dynamic builders) ---
  ...MB_SIMPLE.map(([id, tmpl, item]) => pat(id, tmpl, () => item)),
  pat(
    'spell_mb_exalted_excision_acc',
    'you gain a {sign:sign} {amt:int} accuracy bonus with the strike for each spell from the channel divinity and prayer mystic spheres that you are attuned to',
    () => ({ kind: 'unmodeled_domain', domain: 'modifier_rule' }),
    { priorityGroup: 'accuracy_bonus_strike', priority: 10 },
  ),
  pat(
    'spell_mb_greater_foresee_safety',
    'at the end of your next turn , you become briefly braced , and you cannot be partially unaware or unaware of attacks',
    () => ({ kind: 'sustain_trigger_spec', phase: 'end_of_turn' }),
    { priorityGroup: 'spell_condition_rider', priority: 14 },
  ),
  pat(
    'spell_mb_reveal_vuln_attack',
    'make an attack vs . {def1:defense} with a {accSign:sign} {accAmount:int} accuracy {accLabel:bonus|penalty} against {n:int} creature or object within {range:rangeBand} range',
    (m) => ({
      kind: 'attack_single',
      defenses: ['mental'],
      range: toRangeBandCode(strCapture(m, 'range')),
      accuracyModifier:
        strCapture(m, 'accSign') === '-'
          ? -Number.parseInt(strCapture(m, 'accAmount'), 10)
          : Number.parseInt(strCapture(m, 'accAmount'), 10),
    }),
  ),
  pat(
    'spell_mb_allies_radius_brief_effect',
    'all allies within a {size:areaSize} radius from you are briefly {e1:effect}',
    (m) => ({
      kind: 'ally_boon_target',
      targetScope: 'ally',
      effects: [effectCapture(m, 'e1')],
      duration: 'brief',
    }),
  ),
  pat(
    'spell_mb_allies_radius_honed_until',
    'all allies within a {size:areaSize} radius from you are {e1:effect} until your next turn',
    (m) => ({
      kind: 'ally_boon_target',
      targetScope: 'ally',
      effects: [effectCapture(m, 'e1')],
      duration: 'brief',
    }),
  ),
  pat(
    'spell_mb_fling_both_damage_half',
    'the target and the thrown object each take {dice:dice} damage + half power',
    (m) => ({
      kind: 'damage_formula',
      formula: { dice: parseDiceToken(strCapture(m, 'dice')), powerFactor: 0.5 },
    }),
  ),
  pat(
    'spell_mb_fling_both_damage_full',
    'the target and the thrown object each take {dice:dice} damage + power',
    (m) => ({
      kind: 'damage_formula',
      formula: { dice: parseDiceToken(strCapture(m, 'dice')), powerFactor: 1 },
    }),
  ),
  pat(
    'spell_mb_meteor_awareness',
    'creatures can generally identify what area the meteor will fall into with a dv {dv:int} awareness check',
    (m) => ({
      kind: 'hazard_repeat_spec',
      mode: 'delayed_form',
      awarenessDv: Number.parseInt(strCapture(m, 'dv'), 10),
    }),
  ),
  pat(
    'spell_mb_rippling_earthwave',
    'make an attack vs . {def1:defense} against all {size:areaSize} or smaller grounded enemies in [dup: in] a {aSize:areaSize} {shape:areaShape} from you',
    (m) => ({
      kind: 'attack_area',
      defenses: ['brawn'],
      shape: strCapture(m, 'shape') as 'burst' | 'cone' | 'line' | 'radius',
      size: toAreaSizeCode(strCapture(m, 'aSize')),
      selector: 'enemies',
      from: 'you',
      groundedSameSurface: true,
    }),
    { priorityGroup: 'attack_vs', priority: 18 },
  ),
  pat(
    'spell_mb_dice_plus_power_prone',
    '{dice:dice} damage + power , and the target falls prone',
    (m) => ({
      kind: 'damage_and_effect',
      formula: { dice: parseDiceToken(strCapture(m, 'dice')), powerFactor: 1 },
      effect: 'prone',
      duration: 'condition',
    }),
    { priorityGroup: 'damage_per_power', priority: 12 },
  ),
  pat(
    'spell_mb_swallowed_damage',
    '{dice:dice} damage plus {pDice:dice} per {per:int} power , and the target is briefly slowed',
    (m) => ({
      kind: 'damage_and_effect',
      formula: {
        dice: parseDiceToken(strCapture(m, 'dice')),
        powerPerDie: {
          die: parseDiceToken(strCapture(m, 'pDice')),
          powerPer: Number.parseInt(strCapture(m, 'per'), 10),
        },
      },
      effect: 'slowed',
      duration: 'brief',
    }),
    { priorityGroup: 'damage_per_power', priority: 15 },
  ),
];
