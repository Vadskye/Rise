/**
 * Spell tiered sustain escalation lists, "This has the following effects:" bullet
 * headers, burn DoT variants, double/triple damage riders, and recurring
 * condition-rider patterns (Layer 3, pure).
 * Combined into a single validated registry in `parser/clause_patterns.ts`.
 */

import type { PatternDef } from '@src/compiler/pattern_dsl';
import {
  effectCapture,
  intCapture,
  optStrCapture,
  parseDiceToken,
  pat,
  strCapture,
  type ParsedClauseItem,
} from '@src/compiler/parser/patterns/shared';

function multWordValue(word: string): 2 | 3 {
  return word === 'triple' ? 3 : 2;
}

/** Spell debuff-rider, burn DoT, multiplier, tiered-sustain, and bullet-block patterns. */
export const SPELL_DEBUFF_RIDER_PATTERNS: readonly PatternDef<ParsedClauseItem>[] = [
  // --- Ambient cast/sustain sound headers on tiered sustain spells ---
  pat(
    'spell_tiered_sustain_ambient_sound',
    'when you cast or sustain this spell , {element:air|water|electricity} loudly {verb1:rushes|swirls|arcs} [hasVerb2: and {verb2:crashes|crackles}] around you',
    () => ({ kind: 'sustain_trigger_spec', phase: 'on_cast_or_sustain' }),
    { priorityGroup: 'spell_tiered_sustain', priority: 10 },
  ),

  // --- Tiered sustain escalation sentences (`Never:` / `Once:` / `2 or more times:`) ---
  pat(
    'spell_tiered_sustain_single_effect',
    '{tier:never|once} : you are [isBrief: briefly] {effect:effect} [thisTurn: this turn]',
    (m) => ({
      kind: 'self_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'brief',
    }),
    { priorityGroup: 'spell_tiered_sustain', priority: 12 },
  ),
  pat(
    'spell_tiered_sustain_two_effects',
    '{tier:never|once} : you are [isBrief1: briefly] {eff1:effect} [thisTurn1: this turn] and [isBrief2: briefly] {eff2:effect}',
    (m) => ({
      kind: 'self_effect_pair',
      effects: [effectCapture(m, 'eff1'), effectCapture(m, 'eff2')],
      duration: 'brief',
    }),
    { priorityGroup: 'spell_tiered_sustain', priority: 14 },
  ),
  pat(
    'spell_tiered_sustain_more_two_effects',
    '{count:int} or more times : you are [isBrief: briefly] {eff1:effect} [thisTurn: this turn] and [isBrief2: briefly] {eff2:effect}',
    (m) => ({
      kind: 'self_effect_pair',
      effects: [effectCapture(m, 'eff1'), effectCapture(m, 'eff2')],
      duration: 'brief',
    }),
    { priorityGroup: 'spell_tiered_sustain', priority: 14 },
  ),
  pat(
    'spell_tiered_sustain_more_three_effects',
    '{count:int} or more times : you are {eff1:effect} and {eff2:effect} this turn , and briefly {eff3:effect}',
    (m) => ({
      kind: 'self_effect_pair',
      effects: [effectCapture(m, 'eff1'), effectCapture(m, 'eff3')],
      duration: 'brief',
    }),
    { priorityGroup: 'spell_tiered_sustain', priority: 16 },
  ),
  pat(
    'spell_tiered_sustain_chain_once',
    'once : this turn , you are {effect:effect} and your abilities that chain can chain an additional time',
    (m) => ({
      kind: 'self_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'brief',
    }),
    { priorityGroup: 'spell_tiered_sustain', priority: 15 },
  ),
  pat(
    'spell_tiered_sustain_chain_more',
    '{count:int} or more times : this turn , you are {effect:effect} and all of your targeted abilities can chain an additional time',
    (m) => ({
      kind: 'self_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'brief',
    }),
    { priorityGroup: 'spell_tiered_sustain', priority: 15 },
  ),

  // --- "This has the following effects:" bullet-list opener clauses ---
  pat(
    'spell_following_effects_skill_bonus',
    'this has the following effects : you gain a + {amount:int} enhancement bonus to the {skill:flexibility|stealth|athletics|perception|acrobatics} skill',
    () => ({ kind: 'unmodeled_domain', domain: 'non_combat_utility' }),
    { priorityGroup: 'spell_following_effects', priority: 12 },
  ),
  pat(
    'spell_following_effects_resist_vuln',
    'this has the following effects : you are resistant to {resElem:element} attacks , but vulnerable to {vuln1:element} and {vuln2:element} attacks',
    () => ({ kind: 'unmodeled_domain', domain: 'damage_reduction' }),
    { priorityGroup: 'spell_following_effects', priority: 12 },
  ),
  pat(
    'spell_following_effects_no_legs_prone',
    'this has the following effects : it has no functioning legs , causing it to be permanently prone',
    () => ({ kind: 'target_effect', effect: 'prone', duration: 'condition' }),
    { priorityGroup: 'spell_following_effects', priority: 12 },
  ),

  // --- Burn DoT variants (`briefly burns for <dice> ...`) ---
  // Note: bare `the target [also] briefly burns for <dice> damage` is a strict prefix
  // of ungrouped patterns in `spell_buffs.ts` / `maneuver_debuffs_shouts.ts` /
  // `spell_attacks_debuffs.ts`, so only non-colliding variants are registered here.
  pat(
    'spell_burn_for_dice_only',
    'the target [hasAlso: also] briefly burns for {dice:dice} damage',
    (m) => ({
      kind: 'burn_for_damage',
      formula: {
        dice: parseDiceToken(strCapture(m, 'dice')),
      },
    }),
    { priorityGroup: 'burn_for_damage', priority: 10 },
  ),
  pat(
    'spell_burn_for_dice_plus_per_power',
    'the target [hasAlso: also] briefly burns for {dice:dice} damage plus {perDie:dice} per {perPower:int} power',
    (m) => ({
      kind: 'burn_for_damage',
      formula: {
        dice: parseDiceToken(strCapture(m, 'dice')),
        powerPerDie: {
          die: parseDiceToken(strCapture(m, 'perDie')),
          powerPer: intCapture(m, 'perPower'),
        },
      },
    }),
    { priorityGroup: 'burn_for_damage', priority: 14 },
  ),
  pat(
    'spell_burn_on_manufactured_weapon_hit',
    'whenever a target hits a creature with a strike using a manufactured weapon , the struck creature briefly burns for {dice:dice} damage',
    (m) => ({
      kind: 'burn_for_damage',
      formula: { dice: parseDiceToken(strCapture(m, 'dice')) },
    }),
    { priorityGroup: 'burn_for_damage', priority: 12 },
  ),

  // --- `Double damage, and ...` / `Triple damage, and ...` ---
  pat(
    'spell_mult_damage_and_also_brief_effect',
    '{multWord:double|triple} damage , and the target is also briefly {effect:effect}',
    (m) => ({
      kind: 'damage_and_effect',
      globalMultiplier: multWordValue(strCapture(m, 'multWord')),
      effect: effectCapture(m, 'effect'),
      duration: 'brief',
    }),
    { priorityGroup: 'spell_mult_damage_rider', priority: 12 },
  ),
  pat(
    'spell_mult_damage_and_effect_condition',
    '{multWord:double|triple} damage , and the target is [hasAlso: also] {effect:effect} as a condition',
    (m) => ({
      kind: 'damage_and_effect',
      globalMultiplier: multWordValue(strCapture(m, 'multWord')),
      effect: effectCapture(m, 'effect'),
      duration: 'condition',
    }),
    { priorityGroup: 'spell_mult_damage_rider', priority: 12 },
  ),
  pat(
    'spell_mult_damage_and_invisible',
    '{multWord:double|triple} damage , and the target [hasAlso: also] briefly treats you as invisible',
    (m) => ({
      kind: 'damage_and_effect',
      globalMultiplier: multWordValue(strCapture(m, 'multWord')),
      effect: 'invisible',
      duration: 'brief',
    }),
    { priorityGroup: 'spell_mult_damage_rider', priority: 12 },
  ),
  pat(
    'spell_mult_damage_and_stasis',
    '{multWord:double|triple} damage , and at the end of your turn , the target is briefly locked in stasis',
    (m) => ({
      kind: 'damage_and_effect',
      globalMultiplier: multWordValue(strCapture(m, 'multWord')),
      effect: 'stasis',
      duration: 'brief',
    }),
    { priorityGroup: 'spell_mult_damage_rider', priority: 12 },
  ),
  pat(
    'spell_mult_damage_and_random_effects',
    '{multWord:double|triple} damage , and the target suffers {count:int} random effects instead of {baseCount:int}',
    (m) => ({
      kind: 'strike_multiplier',
      globalMultiplier: multWordValue(strCapture(m, 'multWord')),
    }),
    { priorityGroup: 'spell_mult_damage_rider', priority: 10 },
  ),
  pat(
    'spell_each_strike_mult_damage',
    'each strike deals {multWord:double|triple} damage',
    (m) => ({
      kind: 'strike_multiplier',
      globalMultiplier: multWordValue(strCapture(m, 'multWord')),
    }),
    { priorityGroup: 'spell_mult_damage_rider', priority: 10 },
  ),
  pat(
    'spell_mundane_melee_strike_mult_natural',
    'make a mundane melee strike that deals {multWord:double|triple} damage using natural weapons',
    (m) => ({
      kind: 'strike',
      isMelee: true,
      isDualStrike: false,
      strikeCount: 1,
      globalMultiplier: multWordValue(strCapture(m, 'multWord')),
    }),
    { priorityGroup: 'make_typed_melee_strike', priority: 13 },
  ),

  // --- Recurring condition-rider sentences (target) ---
  pat(
    'spell_in_addition_target_effect',
    'in addition , the target is [isBrief: briefly] {effect:effect} [hasOf: of you] [hasBy: by you] [asCond: as a condition]',
    (m) => ({
      kind: 'target_effect',
      effect: effectCapture(m, 'effect'),
      duration: m.flags.asCond ? 'condition' : 'brief',
    }),
    { priorityGroup: 'spell_condition_rider', priority: 12 },
  ),
  pat(
    'spell_in_addition_it_effect',
    'in addition , it is [isBrief: briefly] {effect:effect} [hasOf: of you] [hasBy: by you] [asCond: as a condition]',
    (m) => ({
      kind: 'target_effect',
      effect: effectCapture(m, 'effect'),
      duration: m.flags.asCond ? 'condition' : 'brief',
    }),
    { priorityGroup: 'spell_condition_rider', priority: 12 },
  ),
  pat(
    'spell_in_addition_target_effect_and_dot',
    'in addition , the target briefly is {effect:effect} and {dotVerb:bleeds|burns|corrodes} for {dice:dice} [hasExtra: + {extraDice:dice}] damage',
    (m) => {
      const extraRaw = optStrCapture(m, 'extraDice');
      return {
        kind: 'damage_and_effect',
        effect: effectCapture(m, 'effect'),
        duration: 'brief',
        formula: {
          dice: parseDiceToken(strCapture(m, 'dice')),
          ...(extraRaw ? { extraDice: parseDiceToken(extraRaw) } : {}),
        },
      };
    },
    { priorityGroup: 'spell_condition_rider', priority: 14 },
  ),
  pat(
    'spell_in_addition_target_effect_and_ice_crystal',
    'in addition , the target is [isBrief: briefly] {effect:effect} [asCond: as a condition] , and you gain an [hasAdd: additional] ice crystal',
    (m) => ({
      kind: 'target_effect',
      effect: effectCapture(m, 'effect'),
      duration: m.flags.asCond ? 'condition' : 'brief',
    }),
    { priorityGroup: 'spell_condition_rider', priority: 15 },
  ),
  pat(
    'spell_target_effect_cond_and_ice_crystal',
    'the target is {effect:effect} as a condition , and you gain an [hasAdd: additional] ice crystal',
    (m) => ({
      kind: 'target_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'condition',
    }),
    { priorityGroup: 'target_effect_state', priority: 15 },
  ),
  pat(
    'spell_target_effect_until_next_turn',
    'the target is [hasAlso: also] {effect:effect} [hasBy: by you] [hasOf: of you] until your next turn',
    (m) => ({
      kind: 'target_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'brief',
    }),
    { priorityGroup: 'spell_condition_rider', priority: 12 },
  ),
  pat(
    'spell_target_effect_until_short_rest',
    'the target is [hasAlso: also] {effect:effect} [hasBy: by you] [hasOf: of you] until it finishes a short rest',
    (m) => ({
      kind: 'target_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'brief',
    }),
    { priorityGroup: 'spell_condition_rider', priority: 12 },
  ),
  pat(
    'spell_target_brief_effect_plus_ranged_def',
    'the target is briefly {effect:effect} and gains a + {amount:int} bonus to all defenses against ranged strikes',
    (m) => ({
      kind: 'target_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'brief',
    }),
    { priorityGroup: 'brief_effect_target', priority: 16 },
  ),
  pat(
    'spell_target_effect_pair_single_condition',
    'the target is {eff1:effect} and {eff2:effect} as a single condition',
    (m) => ({
      kind: 'target_effect_pair',
      effects: [effectCapture(m, 'eff1'), effectCapture(m, 'eff2')],
      duration: 'condition',
    }),
    { priorityGroup: 'spell_condition_rider', priority: 13 },
  ),
  pat(
    'spell_target_prone_and_brief_effect',
    'the target falls prone and is briefly {effect:effect}',
    (m) => ({
      kind: 'target_effect_pair',
      effects: ['prone', effectCapture(m, 'effect')],
      duration: 'brief',
    }),
    { priorityGroup: 'target_effect_state', priority: 15 },
  ),
  pat(
    'spell_target_brief_effect_on_return',
    'the target is briefly {effect:effect} when it returns',
    (m) => ({
      kind: 'target_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'brief',
    }),
    { priorityGroup: 'brief_effect_target', priority: 16 },
  ),
  pat(
    'spell_target_brief_effect_sunlight',
    'the target is briefly {effect:effect} , and it suffers consequences as if it had been struck by a beam of natural sunlight',
    (m) => ({
      kind: 'target_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'brief',
    }),
    { priorityGroup: 'brief_effect_target', priority: 16 },
  ),
  pat(
    'spell_damage_dice_and_target_effect',
    '{dice:dice} damage [hasPower: + power] , and the target is [isBrief: briefly] {effect:effect} [asCond: as a condition]',
    (m) => ({
      kind: 'damage_and_effect',
      formula: {
        dice: parseDiceToken(strCapture(m, 'dice')),
        ...(m.flags.hasPower ? { powerFactor: 1 as const } : {}),
      },
      effect: effectCapture(m, 'effect'),
      duration: m.flags.asCond ? 'condition' : 'brief',
    }),
    { priorityGroup: 'damage_per_power', priority: 11 },
  ),
  pat(
    'spell_target_effect_if_injured_typo_missing_verb',
    'if it injured , is also {effect:effect} [hasBy: by you] [asCond: as a condition]',
    (m) => ({
      kind: 'target_effect',
      effect: effectCapture(m, 'effect'),
      duration: m.flags.asCond ? 'condition' : 'brief',
    }),
    { priorityGroup: 'spell_condition_rider', priority: 12 },
  ),
  pat(
    'spell_target_effect_if_injured_typo_missing_subj',
    'if it is injured , is also {effect:effect} [hasBy: by you] [asCond: as a condition]',
    (m) => ({
      kind: 'target_effect',
      effect: effectCapture(m, 'effect'),
      duration: m.flags.asCond ? 'condition' : 'brief',
    }),
    { priorityGroup: 'spell_condition_rider', priority: 12 },
  ),
  pat(
    'spell_while_injured_pair_by_you',
    'while it is injured , it is {eff1:effect} by you and {eff2:effect} by you',
    (m) => ({
      kind: 'target_effect_pair',
      effects: [effectCapture(m, 'eff1'), effectCapture(m, 'eff2')],
      duration: 'condition',
    }),
    { priorityGroup: 'spell_while_injured', priority: 15 },
  ),
  pat(
    'spell_prevent_cast_brief_effect',
    'when this spell prevents the target from casting a spell , the target is also briefly {effect:effect}',
    (m) => ({
      kind: 'target_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'brief',
    }),
    { priorityGroup: 'spell_condition_rider', priority: 12 },
  ),
  pat(
    'spell_target_effect_pair_until_next_turn',
    'the target is {eff1:effect} and {eff2:effect} until your next turn',
    (m) => ({
      kind: 'target_effect_pair',
      effects: [effectCapture(m, 'eff1'), effectCapture(m, 'eff2')],
      duration: 'brief',
    }),
    { priorityGroup: 'spell_condition_rider', priority: 12 },
  ),

  // --- Recurring condition-rider sentences (self & allies) ---
  pat(
    'spell_each_target_effect_until_next_turn',
    'each target is {effect:effect} until your next turn',
    (m) => ({
      kind: 'target_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'brief',
    }),
    { priorityGroup: 'spell_condition_rider', priority: 12 },
  ),
  pat(
    'spell_each_target_brief_either_pair',
    'each target is briefly either {eff1:effect} or {eff2:effect}',
    (m) => ({
      kind: 'target_effect_pair',
      effects: [effectCapture(m, 'eff1'), effectCapture(m, 'eff2')],
      duration: 'brief',
    }),
    { priorityGroup: 'spell_condition_rider', priority: 12 },
  ),
  pat(
    'spell_you_and_allies_radius_effect',
    'you and all allies within a {size:areaSize} radius from you are {effect:effect} until your next turn',
    (m) => ({
      kind: 'ally_boon_target',
      targetScope: 'self_and_allies',
      effects: [effectCapture(m, 'effect')],
      duration: 'brief',
    }),
    { priorityGroup: 'spell_condition_rider', priority: 12 },
  ),
  pat(
    'spell_allies_in_area_effect_until_next_turn',
    'if you do , each of your allies in the area becomes {effect:effect} until your next turn',
    (m) => ({
      kind: 'ally_boon_target',
      targetScope: 'ally',
      effects: [effectCapture(m, 'effect')],
      duration: 'brief',
    }),
    { priorityGroup: 'spell_condition_rider', priority: 12 },
  ),
  pat(
    'spell_you_become_effect_this_turn',
    'you become {effect:effect} this turn',
    (m) => ({
      kind: 'self_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'brief',
    }),
    { priorityGroup: 'spell_condition_rider', priority: 11 },
  ),
  pat(
    'spell_this_makes_you_effect',
    'this makes you {effect:effect}',
    (m) => ({
      kind: 'self_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'brief',
    }),
    { priorityGroup: 'spell_condition_rider', priority: 11 },
  ),
  pat(
    'spell_light_makes_you_effect',
    'the light makes you {effect:effect}',
    (m) => ({
      kind: 'self_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'brief',
    }),
    { priorityGroup: 'spell_condition_rider', priority: 11 },
  ),
  pat(
    'spell_this_makes_you_effect_failure_chance',
    'this makes you {effect:effect} , and causes all attacks against you to have a {pct:int} % failure chance',
    (m) => ({
      kind: 'self_effect_pair',
      effects: [effectCapture(m, 'effect'), 'failure chance'],
      duration: 'brief',
    }),
    { priorityGroup: 'spell_condition_rider', priority: 13 },
  ),
  pat(
    'spell_this_causes_you_to_be_brief_effect',
    'this causes you to [dupTo: to] be briefly {effect:effect}',
    (m) => ({
      kind: 'self_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'brief',
    }),
    { priorityGroup: 'spell_condition_rider', priority: 11 },
  ),
  pat(
    'spell_this_causes_you_def_bonus_and_effect',
    'this causes you to briefly gain a + {amount:int} bonus to your {def:defense} defense and become {effect:effect}',
    (m) => ({
      kind: 'self_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'brief',
    }),
    { priorityGroup: 'spell_condition_rider', priority: 12 },
  ),
  pat(
    'spell_end_of_next_turn_brief_self_effect',
    'at the end of your next turn , you become briefly {effect:effect}',
    (m) => ({
      kind: 'self_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'brief',
    }),
    { priorityGroup: 'spell_condition_rider', priority: 11 },
  ),
  pat(
    'spell_when_effect_ends_self_effect',
    'when {det:this|that} effect ends , you {verb:are|become} [isBrief: briefly] {effect:effect} [asCond: as a condition]',
    (m) => ({
      kind: 'self_effect',
      effect: effectCapture(m, 'effect'),
      duration: m.flags.asCond ? 'condition' : 'brief',
    }),
    { priorityGroup: 'spell_condition_rider', priority: 12 },
  ),
  pat(
    'spell_on_enemy_injure_you_brief_effect',
    'if an enemy attack injures you during this effect , you become briefly {effect:effect}',
    (m) => ({
      kind: 'self_effect',
      effect: effectCapture(m, 'effect'),
      duration: 'brief',
    }),
    { priorityGroup: 'spell_condition_rider', priority: 12 },
  ),
  pat(
    'spell_sustain_brief_effect_half_damage',
    'whenever you cast or sustain this spell , you briefly are {effect:effect} and take half damage from all sources',
    (m) => ({
      kind: 'sustain_self_effect',
      effects: [effectCapture(m, 'effect')],
      halfDamageAllSources: true,
    }),
    { priorityGroup: 'spell_condition_rider', priority: 14 },
  ),
  pat(
    'spell_start_of_turn_choose_self_pair',
    'at the start of your turn , you can choose to become {eff1:effect} and {eff2:effect} during that turn as a free action',
    (m) => ({
      kind: 'self_effect_pair',
      effects: [effectCapture(m, 'eff1'), effectCapture(m, 'eff2')],
      duration: 'brief',
    }),
    { priorityGroup: 'spell_condition_rider', priority: 13 },
  ),

  // --- Remaining element vuln/res/imm, invis, illumination, and status clauses ---
  // Note: poison, powderkeg burn, chilling slash delayed damage, and size-change
  // templates collide with ungrouped patterns in spell_form_flicker.ts,
  // maneuver_debuffs_shouts.ts, and spell_attacks_debuffs.ts; handled there.
  pat(
    'spell_while_injured_elem_mod',
    'in addition , while it is injured , it is {mod:vulnerable|resistant|immune} to {element:element} {noun:abilities|attacks}',
    () => ({ kind: 'unmodeled_domain', domain: 'damage_reduction' }),
    { priorityGroup: 'spell_while_injured', priority: 16 },
  ),
  pat(
    'spell_briefly_elem_mod',
    'in addition , it is briefly {mod:vulnerable|resistant|immune} to {element:element} {noun:abilities|attacks}',
    () => ({ kind: 'unmodeled_domain', domain: 'damage_reduction' }),
    { priorityGroup: 'spell_condition_rider', priority: 16 },
  ),
  pat(
    'spell_oil_slick_prone_elem_mod',
    'the target falls prone , and is briefly {mod:vulnerable|resistant|immune} to {element:element} {noun:abilities|attacks}',
    () => ({ kind: 'target_effect', effect: 'prone', duration: 'brief' }),
    { priorityGroup: 'target_effect_state', priority: 16 },
  ),
  pat(
    'spell_flense_vulnerable_all',
    'the target becomes vulnerable to all damage as a condition',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'damage_reduction',
    }),
  ),
  pat(
    'spell_you_become_invisible',
    'you become invisible',
    () => ({
      kind: 'self_effect',
      effect: 'invisible',
      duration: 'brief',
    }),
    { priorityGroup: 'spell_condition_rider', priority: 16 },
  ),
  pat(
    'spell_shadow_blossom_failure_chance',
    'all attacks against you briefly have a {pct:int} % failure chance',
    () => ({ kind: 'self_effect', effect: 'failure chance', duration: 'brief' }),
  ),
  pat(
    'spell_flash_illumination_around_you',
    'in addition , brilliant illumination briefly fills a {dist:int} foot radius around you',
    () => ({ kind: 'unmodeled_domain', domain: 'non_combat_utility' }),
  ),
  pat(
    'spell_flash_illumination_around_area',
    'in addition , brilliant illumination briefly fills a {dist:int} foot radius around the area',
    () => ({ kind: 'unmodeled_domain', domain: 'non_combat_utility' }),
  ),
  pat(
    'spell_solar_flare_illumination',
    'when you cast this spell , brilliant illumination briefly fills a {dist:int} foot radius emanation around you',
    () => ({ kind: 'unmodeled_domain', domain: 'non_combat_utility' }),
  ),
  pat(
    'spell_pillars_of_light_illumination',
    'whether you hit or miss , brilliant illumination briefly fills a {dist:int} foot radius from each area',
    () => ({ kind: 'unmodeled_domain', domain: 'non_combat_utility' }),
  ),
  pat(
    'spell_target_body_deteriorates',
    "[inAdd: in addition ,] the target's body deteriorates as a condition",
    () => ({ kind: 'unmodeled_domain', domain: 'modifier_rule' }),
  ),
  pat('spell_lightward_field', 'you are briefly protected by a field of light', () => ({
    kind: 'unmodeled_domain',
    domain: 'damage_reduction',
  })),
  pat(
    'spell_solipsism_immune_after',
    'after this effect ends , the target becomes immune to it until it finishes a short rest',
    () => ({ kind: 'unmodeled_domain', domain: 'modifier_rule' }),
  ),
];
