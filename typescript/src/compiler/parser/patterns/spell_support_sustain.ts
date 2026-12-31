/**
 * Spell sustain/attune maintenance, ice-crystal tracking, healing, cleanse,
 * falling-damage reduction, aquatic utility, and attack-roll reroll patterns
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
  type SpellUnmodeledDomainKind,
} from '@src/compiler/parser/patterns/shared';

const dom = (
  id: string,
  tpl: string,
  domain: SpellUnmodeledDomainKind,
): PatternDef<ParsedClauseItem> => pat(id, tpl, () => ({ kind: 'unmodeled_domain', domain }));

const sus = (
  id: string,
  tpl: string,
  phase: 'on_cast_or_sustain' | 'on_sustain' | 'start_of_turn' | 'end_of_turn' | 'on_attack_roll',
  dismissOnUse?: boolean,
): PatternDef<ParsedClauseItem> =>
  pat(id, tpl, () => ({
    kind: 'sustain_trigger_spec',
    phase,
    ...(dismissOnUse ? { dismissOnUse } : {}),
  }));

/** Spell sustain/attune, healing, cleanse, and remaining cantrip pattern definitions. */
export const SPELL_SUPPORT_SUSTAIN_PATTERNS: readonly PatternDef<ParsedClauseItem>[] = [
  // --- Sustain / attune maintenance & dismissal ---
  pat(
    'spell_sustain_half_damage_all',
    'whenever you cast or sustain this spell , you briefly take half damage from all sources',
    () => ({
      kind: 'damage_reduction_spec',
      damageMultiplierTaken: 0.5,
    }),
    { priorityGroup: 'spell_sustain_phase', priority: 10 },
  ),
  pat(
    'spell_sustain_protective_bubble',
    'whenever you cast or sustain this spell , you are briefly surrounded by a protective bubble of water',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_cast_or_sustain',
    }),
    { priorityGroup: 'spell_sustain_phase', priority: 10 },
  ),
  pat(
    'spell_sustain_blink_in_out',
    'whenever you cast or sustain this spell , you briefly blink in and out of existence in response to attacks',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_cast_or_sustain',
    }),
    { priorityGroup: 'spell_sustain_phase', priority: 10 },
  ),
  pat(
    'spell_sustain_dismiss_unless_ice_crystal',
    'at the end of your turn , if you are injured , this effect is dismissed unless you spend an ice crystal',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'end_of_turn',
      dismissOnUse: true,
      iceCrystalDelta: -1,
    }),
  ),
  pat(
    'spell_sustain_dismiss_after_action',
    'after you {action:do|sprint} [inThisWay: in this way] , this {unit:ability|effect} is dismissed',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_sustain',
      dismissOnUse: true,
    }),
    { priorityGroup: 'spell_dismiss', priority: 10 },
  ),
  pat(
    'spell_sustain_dismiss_after_enhance',
    'after you enhance a {unit:strike|spell} in this way , this ability is dismissed',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_sustain',
      dismissOnUse: true,
    }),
    { priorityGroup: 'spell_dismiss', priority: 10 },
  ),
  pat(
    'spell_sustain_dismiss_after_rewind',
    'after you rewind time in this way , this ability is dismissed',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_sustain',
      dismissOnUse: true,
    }),
    { priorityGroup: 'spell_dismiss', priority: 10 },
  ),
  pat(
    'spell_sustain_dismiss_end_of_that_turn',
    'at the {timing:start|end} of that turn , this ability is dismissed',
    (m) => ({
      kind: 'sustain_trigger_spec',
      phase: strCapture(m, 'timing') === 'start' ? 'start_of_turn' : 'end_of_turn',
      dismissOnUse: true,
    }),
  ),
  pat('spell_sustain_dismiss_then', 'then , this effect is dismissed', () => ({
    kind: 'sustain_trigger_spec',
    phase: 'on_sustain',
    dismissOnUse: true,
  })),
  pat('spell_sustain_dismiss_if_you_do', 'if you do , this ability is dismissed', () => ({
    kind: 'sustain_trigger_spec',
    phase: 'on_sustain',
    dismissOnUse: true,
  })),

  // --- Ice-crystal tracking (`Crystal Growth` & frost spells) ---
  pat(
    'spell_ice_crystal_gain_if_none',
    'if you have no ice crystals , you gain {count:int} ice crystal',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_cast_or_sustain',
      iceCrystalDelta: 1,
    }),
  ),
  pat(
    'spell_ice_crystal_sustain_no_melt',
    'whenever you sustain this spell , if you have exactly {count:int} ice crystal , it does not melt this turn',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_sustain',
      iceCrystalDelta: 0,
    }),
  ),
  pat(
    'spell_ice_crystal_gain_unconditional',
    '[thenWord: then ,] you gain {art:a|an} ice crystal',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_cast_or_sustain',
      iceCrystalDelta: 1,
    }),
    { priorityGroup: 'spell_ice_crystal_gain', priority: 10 },
  ),
  pat(
    'spell_ice_crystal_gain_on_liquid',
    'at the end of your turn , if you are standing on a {size:areaSize} or larger freezable liquid and have no ice crystals , you gain an ice crystal',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'end_of_turn',
      iceCrystalDelta: 1,
    }),
  ),
  pat(
    'spell_ice_crystal_gain_if_target_size',
    'if the target is a {size:areaSize} or larger creature , you gain {art:a|an} ice crystal',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_cast_or_sustain',
      iceCrystalDelta: 1,
    }),
  ),
  pat(
    'spell_ice_crystal_gain_if_hit_size',
    'if you hit any {size:areaSize} or larger creature with the strike , you gain {art:a|an} ice crystal',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_cast_or_sustain',
      iceCrystalDelta: 1,
    }),
  ),
  pat(
    'spell_ice_crystal_gain_if_injure_size',
    'if you injure any {size:areaSize} or larger {noun:creature|creatures} with this spell , you gain {art:a|an} ice crystal',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_cast_or_sustain',
      iceCrystalDelta: 1,
    }),
  ),

  // --- End-of-turn healing (`Flow of Life` & regeneration spells) ---
  pat(
    'spell_heal_eot_self_power',
    'at the end of your turn , you regain hit points equal to your power [min1: ( minimum 1 )]',
    () => ({
      kind: 'heal_clause',
      targetScope: 'self',
      powerMultiplier: 1,
      self: true,
    }),
    { priorityGroup: 'spell_heal_eot', priority: 10 },
  ),
  pat(
    'spell_heal_eot_self_half_power',
    'at the end of your turn , you regain hit points equal to half your power',
    () => ({
      kind: 'heal_clause',
      targetScope: 'self',
      powerMultiplier: 0.5,
      self: true,
    }),
    { priorityGroup: 'spell_heal_eot', priority: 10 },
  ),
  pat(
    'spell_heal_eot_self_dice_half_power',
    'at the end of your turn , you regain {dice:dice} hit points + half power',
    (m) => ({
      kind: 'heal_clause',
      targetScope: 'self',
      dice: parseDiceToken(strCapture(m, 'dice')),
      powerMultiplier: 0.5,
      self: true,
    }),
    { priorityGroup: 'spell_heal_eot', priority: 12 },
  ),
  pat(
    'spell_heal_eot_self_dice_plus_per_power',
    'at the end of your turn , you regain {dice:dice} hit points plus {extra:dice} per {perPower:int} power',
    (m) => ({
      kind: 'heal_clause',
      targetScope: 'self',
      dice: parseDiceToken(strCapture(m, 'dice')),
      powerMultiplier: 1,
      self: true,
    }),
    { priorityGroup: 'spell_heal_eot', priority: 12 },
  ),
  pat(
    'spell_heal_brief_regen_per_power',
    'the target briefly regains {dice:dice} hit points + {flat:int} per power at the end of each of its turns',
    (m) => ({
      kind: 'heal_clause',
      targetScope: 'ally',
      dice: parseDiceToken(strCapture(m, 'dice')),
      powerMultiplier: 1,
    }),
  ),
  pat(
    'spell_heal_brief_regen_dice_per_power',
    'the target briefly regains hit points equal to {dice:dice} per {perPower:int} power at the end of each of its turns',
    (m) => ({
      kind: 'heal_clause',
      targetScope: 'ally',
      dice: parseDiceToken(strCapture(m, 'dice')),
      powerMultiplier: 1,
    }),
  ),
  pat(
    'spell_faith_rewarded_timing',
    'at the {timing:start|end} of your next turn , your faith is rewarded',
    (m) => ({
      kind: 'sustain_trigger_spec',
      phase: strCapture(m, 'timing') === 'start' ? 'start_of_turn' : 'end_of_turn',
    }),
  ),
  pat(
    'spell_heal_causes_you_dice_plus_power',
    'this causes you to regain {dice:dice} hit points + power',
    (m) => ({
      kind: 'heal_clause',
      targetScope: 'self',
      dice: parseDiceToken(strCapture(m, 'dice')),
      powerMultiplier: 1,
      self: true,
    }),
    { priorityGroup: 'spell_heal_causes', priority: 10 },
  ),
  pat(
    'spell_heal_causes_you_dice_plus_per_power',
    'this causes you to regain {dice:dice} hit points plus {extra:dice} per {perPower:int} power [hasFocus: , and you become briefly focused]',
    (m) => ({
      kind: 'heal_clause',
      targetScope: 'self',
      dice: parseDiceToken(strCapture(m, 'dice')),
      powerMultiplier: 1,
      self: true,
    }),
    { priorityGroup: 'spell_heal_causes', priority: 12 },
  ),

  // --- Spell targeting, heals & cleanse (`Vivimancy`, `Prayer`, `Channel Divinity`) ---
  pat(
    'spell_choose_self_or_ally_range',
    'choose yourself or an ally within {range:rangeBand} range',
    () => ({
      kind: 'ally_boon_target',
      targetScope: 'self_and_allies',
    }),
  ),
  pat(
    'spell_choose_self_or_one_ally_range',
    '{verb:choose|chose} yourself or {count:int} ally within {range:rangeBand} range',
    () => ({
      kind: 'ally_boon_target',
      targetScope: 'self_and_allies',
    }),
  ),
  pat(
    'spell_heal_target_dice_plus_power',
    'the target regains {dice:dice} hit points + power',
    (m) => ({
      kind: 'heal_clause',
      targetScope: 'ally',
      dice: parseDiceToken(strCapture(m, 'dice')),
      powerMultiplier: 1,
    }),
    { priorityGroup: 'spell_heal_target', priority: 10 },
  ),
  pat(
    'spell_heal_target_dice_plus_half_power',
    'the target regains {dice:dice} hit points + half power [hasShield: and is briefly shielded]',
    (m) => ({
      kind: 'heal_clause',
      targetScope: 'ally',
      dice: parseDiceToken(strCapture(m, 'dice')),
      powerMultiplier: 0.5,
    }),
    { priorityGroup: 'spell_heal_target', priority: 12 },
  ),
  pat(
    'spell_heal_target_dice_plus_flat_per_power',
    'the target regains {dice:dice} hit points + {flat:int} per power',
    (m) => ({
      kind: 'heal_clause',
      targetScope: 'ally',
      dice: parseDiceToken(strCapture(m, 'dice')),
      powerMultiplier: 1,
    }),
    { priorityGroup: 'spell_heal_target', priority: 12 },
  ),
  pat(
    'spell_heal_target_dice_plus_extra_per_n_power',
    'the target regains {dice:dice} hit points plus {extra:dice} per {perPower:int} power [vital: and removes {vitalCount:int} of its vital wounds]',
    (m) => ({
      kind: 'heal_clause',
      targetScope: 'ally',
      dice: parseDiceToken(strCapture(m, 'dice')),
      powerMultiplier: 1,
    }),
    { priorityGroup: 'spell_heal_target', priority: 14 },
  ),
  pat(
    'spell_heal_target_dice_plus_extra_per_power',
    'the target regains {dice:dice} hit points plus {extra:dice} per power',
    (m) => ({
      kind: 'heal_clause',
      targetScope: 'ally',
      dice: parseDiceToken(strCapture(m, 'dice')),
      powerMultiplier: 1,
    }),
    { priorityGroup: 'spell_heal_target', priority: 13 },
  ),
  pat(
    'spell_heal_target_equal_dice_plus_power',
    'the target regains hit points equal to {dice:dice} + your power',
    (m) => ({
      kind: 'heal_clause',
      targetScope: 'ally',
      dice: parseDiceToken(strCapture(m, 'dice')),
      powerMultiplier: 1,
    }),
    { priorityGroup: 'spell_heal_target', priority: 10 },
  ),
  pat(
    'spell_heal_self_and_allies_radius_dice',
    'you and all allies within a {size:areaSize} radius from you each regain {dice:dice} hit points',
    (m) => ({
      kind: 'heal_clause',
      targetScope: 'self_and_allies',
      dice: parseDiceToken(strCapture(m, 'dice')),
      powerMultiplier: 0,
    }),
  ),
  pat(
    'spell_heal_area_next_turn_plus_power',
    'at the {timing:start|end} of your next turn , each {subj:ally|creature} {prep:within|in} the area regains {dice:dice} hit points + power',
    (m) => ({
      kind: 'heal_clause',
      targetScope: strCapture(m, 'subj') === 'ally' ? 'ally' : 'self_and_allies',
      dice: parseDiceToken(strCapture(m, 'dice')),
      powerMultiplier: 1,
    }),
    { priorityGroup: 'spell_heal_area_next', priority: 10 },
  ),
  pat(
    'spell_heal_area_next_turn_plus_per_power',
    'at the {timing:start|end} of your next turn , each {subj:ally|creature} {prep:within|in} the area regains {dice:dice} hit points plus {extra:dice} per {perPower:int} power',
    (m) => ({
      kind: 'heal_clause',
      targetScope: strCapture(m, 'subj') === 'ally' ? 'ally' : 'self_and_allies',
      dice: parseDiceToken(strCapture(m, 'dice')),
      powerMultiplier: 1,
    }),
    { priorityGroup: 'spell_heal_area_next', priority: 12 },
  ),
  pat(
    'spell_heal_if_you_do_plus_power',
    'if you do , you regain {dice:dice} hit points + power',
    (m) => ({
      kind: 'heal_clause',
      targetScope: 'self',
      dice: parseDiceToken(strCapture(m, 'dice')),
      powerMultiplier: 1,
      self: true,
    }),
    { priorityGroup: 'spell_heal_if_you_do', priority: 10 },
  ),
  pat(
    'spell_heal_if_you_do_plus_per_power',
    'if you do , you regain {dice:dice} hit points plus {extra:dice} per {perPower:int} power',
    (m) => ({
      kind: 'heal_clause',
      targetScope: 'self',
      dice: parseDiceToken(strCapture(m, 'dice')),
      powerMultiplier: 1,
      self: true,
    }),
    { priorityGroup: 'spell_heal_if_you_do', priority: 12 },
  ),

  // --- Cleanse clauses (`Prayer`, `Channel Divinity`, `Vivimancy`) ---
  pat('spell_cleanse_self_choice', 'you remove a condition of your choice', () => ({
    kind: 'cleanse_clause',
    count: 1,
    targetScope: 'self',
  })),
  pat(
    'spell_cleanse_allies_range',
    '{count:int} allies within {range:rangeBand} range can each remove a condition',
    () => ({
      kind: 'cleanse_clause',
      count: 1,
      targetScope: 'ally',
    }),
  ),
  pat(
    'spell_cleanse_allies_radius',
    'each ally within a {size:areaSize} radius from you can remove a condition',
    () => ({
      kind: 'cleanse_clause',
      count: 1,
      targetScope: 'ally',
    }),
  ),
  pat(
    'spell_cleanse_eot_each_target',
    'at the end of its turn , each target may remove {count:int} condition of its choice affecting it',
    (m) => ({
      kind: 'cleanse_clause',
      count: intCapture(m, 'count'),
      targetScope: 'ally',
    }),
  ),
  pat(
    'spell_cleanse_potion',
    'when a creature drinks the potion , it spends {stamina:int} stamina and can remove a condition affecting it',
    () => ({
      kind: 'cleanse_clause',
      count: 1,
      targetScope: 'ally',
    }),
  ),

  // --- Falling-damage reduction (`Feather Fall`) ---
  pat(
    'spell_feather_fall_reduction',
    'until your next turn , the target treats all falls as if they were {feet:int} feet shorter for the purpose of determining falling damage',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_cast_or_sustain',
    }),
  ),

  // --- Aquatic utility (`Aquatic Freedom`, `Aquatic Agility`) ---
  pat(
    'spell_gain_slow_swim_speed',
    'you gain a slow swim speed',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_cast_or_sustain',
    }),
    { priorityGroup: 'spell_gain_movement_mode', priority: 20 },
  ),

  // --- Attack-roll reroll + dismiss (`Instant Reversal -- Attack`) ---
  pat('spell_reroll_attack_roll', 'whenever you make an attack roll , you can reroll it', () => ({
    kind: 'sustain_trigger_spec',
    phase: 'on_attack_roll',
    dismissOnUse: true,
  })),
  pat(
    'spell_reroll_timing_after_hit_miss',
    'you can decide to activate this effect after you learn whether the original roll hit or missed',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_attack_roll',
    }),
  ),
  pat(
    'spell_reroll_timing_before_effects',
    'however , you must use it before you learn what the effects of a hit would be , such as the damage it would deal on a hit',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_attack_roll',
    }),
  ),

  // --- Dispel, imbue, enhance, dimensional, seal, delay, cryptic, reflect, fuel, nullify, backlash, convergence ---
  ...(
    [
      [
        'spell_ss_imbue_choose',
        'choose {count:int} weapon you are touching and proficient with',
        'modifier_rule',
      ],
      [
        'spell_ss_enhance_might_dmg',
        'when you do , you deal {dice:dice} extra damage with magical abilities this turn',
        'modifier_rule',
      ],
      ['spell_ss_dim_seal_no_tp', 'the target cannot be teleported', 'movement_mode'],
      [
        'spell_ss_dim_seal_left',
        'an object affected by this spell is left behind if it is carried by a creature that teleports',
        'movement_mode',
      ],
      [
        'spell_ss_dim_lock_extra',
        'extraplanar travel into or out of the area is impossible',
        'movement_mode',
      ],
      [
        'spell_ss_dim_lock_prevents',
        'this prevents all manifestation effects and effects [hasThat: that] teleport targets or move them between planes',
        'movement_mode',
      ],
      [
        'spell_ss_absorb_magic',
        'the next time you are the target of a magical attack , it has no effect on you',
        'dispel_suppress',
      ],
      [
        'spell_ss_spellseal_sealed',
        "the target's magic is partially sealed as a condition",
        'dispel_suppress',
      ],
      [
        'spell_ss_spellseal_fail',
        'the first time it tries to cast a spell , the spell automatically fails with no effect instead',
        'dispel_suppress',
      ],
      [
        'spell_ss_delay_tp_trigger',
        'whenever a creature or object would teleport into a {size:areaSize} radius emanation from you from outside of that area , that teleportation is delayed until its next turn',
        'movement_mode',
      ],
      [
        'spell_ss_delay_tp_stuck',
        'the teleporting creature or object remains stuck in the astral expanse and can take no actions during that time',
        'movement_mode',
      ],
      [
        'spell_ss_delay_tp_no_exp',
        'creatures delayed in this way do not experience a delay , though they may be able to deduce that they were delayed based on observable evidence',
        'movement_mode',
      ],
      [
        'spell_ss_delay_tp_learn',
        'whenever something is delayed in this way , you learn its approximate size and location within the area , allowing you to know which space or spaces it will occupy when it arrives',
        'non_combat_utility',
      ],
      [
        'spell_ss_delay_tp_remain',
        'creatures and objects delayed by this effect remain delayed even if you move such that their destination is no longer within the area of this effect',
        'movement_mode',
      ],
      [
        'spell_ss_delay_tp_not_away',
        'this does not affect teleportation away from or within the area',
        'movement_mode',
      ],
      [
        'spell_ss_cryptic_mimic',
        'whenever you cast a spell , you may choose to mimic the identifying characteristics of a different spell you know',
        'illusion_or_social',
      ],
      [
        'spell_ss_cryptic_change',
        'if you do , the verbal components , somatic components , visual effects , and magical aura of the spell you are casting change to match the mimic spell',
        'illusion_or_social',
      ],
      [
        'spell_ss_cryptic_inspect',
        'this affects inspection of the spell itself by any means',
        'illusion_or_social',
      ],
      [
        'spell_ss_cryptic_no_alter',
        'however , it does not alter the mechanical effects of the spell in any way',
        'illusion_or_social',
      ],
      [
        'spell_ss_cryptic_no_remove',
        'this change cannot fully remove verbal , somatic , or visual components',
        'illusion_or_social',
      ],
      [
        'spell_ss_cryptic_unchanged',
        'if the mimic spell does not have an identifying characteristic , the original characteristic of the spell you are casting is unchanged',
        'illusion_or_social',
      ],
      [
        'spell_ss_cryptic_crit',
        "an observer who gets a critical success to identify the spell's effects can identify the true spell that you are casting",
        'illusion_or_social',
      ],
      ['spell_ss_reflect_prot', 'you are briefly protected by reflective magic', 'dispel_suppress'],
      [
        'spell_ss_reflect_miss',
        'in addition , whenever a creature within {range:rangeBand} range of you misses you with a magical attack , that creature treats itself as a target of that attack in addition to any other targets',
        'dispel_suppress',
      ],
      [
        'spell_ss_reflect_make',
        'in addition , whenever a creature within {range:rangeBand} range of you makes a magical attack against you , that creature treats itself as a target of that attack in addition to any other targets',
        'dispel_suppress',
      ],
      [
        'spell_ss_nullify_unable',
        'the target is briefly unable to use any magical active abilities',
        'dispel_suppress',
      ],
      [
        'spell_ss_nullify_passive',
        'this does not prevent its passive or triggered magical abilities from functioning normally',
        'dispel_suppress',
      ],
      [
        'spell_ss_immune_short_rest',
        'once this effect ends , the target becomes immune to it until it takes a short rest',
        'dispel_suppress',
      ],
      ['spell_ss_backlash_weave', "you weave a trap into the target's magic", 'dispel_suppress'],
      [
        'spell_ss_conv_coalesce',
        'when you cast this spell , magical energy visibly coalesces around you , causing you to radiate multicolored light as a torch',
        'non_combat_utility',
      ],
      [
        'spell_ss_conv_attack',
        'during your next turn , you can spend a standard action to make an attack vs . {def1:defense} against each enemy within a {size:areaSize} radius from you',
        'modifier_rule',
      ],
      [
        'spell_ss_conc_buff',
        'when a creature drinks the potion , it becomes briefly {eff:effect} [has2: and {eff2:effect}] [unt: until its next turn]',
        'resource_economy',
      ],
      [
        'spell_ss_remedy_uncon',
        'if it is unconscious , you choose which vital wound is removed',
        'resource_economy',
      ],
      [
        'spell_ss_remedy_gain',
        'then , it gains a vital wound that imposes a - {pen:int} penalty to its {def1:defense} defense',
        'resource_economy',
      ],
      [
        'spell_ss_vital_roll_pen',
        'however , you [also: also] take a - {pen:int} penalty to your vital rolls',
        'modifier_rule',
      ],
      [
        'spell_ss_goodberries_make',
        'when you cast this spell , you create {n:int} berries',
        'resource_economy',
      ],
      [
        'spell_ss_goodberries_eat',
        'any creature can eat {n:int} berry as a standard action',
        'resource_economy',
      ],
      ['spell_ss_opt_stamina_cost', 'cost : {n:int} optional stamina', 'resource_economy'],
      [
        'spell_ss_circle_death_atk',
        'at the start of your next turn , make a reactive attack vs . {def1:defense} against all creatures in the area',
        'modifier_rule',
      ],
      [
        'spell_ss_lifebomb_atk',
        'at the start of your next turn , make a reactive attack vs . {def1:defense} against all enemies within a {size:areaSize} radius from you',
        'modifier_rule',
      ],
      [
        'spell_ss_vital_end_ignore',
        'whenever you gain a vital wound , you may choose to ignore its vital wound effect',
        'modifier_rule',
      ],
      [
        'spell_ss_vital_end_still',
        'you are still considered to have the vital wound , and it still provides the normal - {pen:int} penalty to future vital rolls',
        'modifier_rule',
      ],
      [
        'spell_ss_vital_end_one',
        'you can only ignore the effects of {n:int} of your vital wounds in this way',
        'modifier_rule',
      ],
      [
        'spell_ss_vital_end_new',
        'if you gain a new vital wound , you can choose to either ignore the new vital wound effect or continue ignoring the old vital wound effect',
        'modifier_rule',
      ],
      [
        'spell_ss_vital_end_after',
        'you can make this choice after learning the vital roll for the new vital wound',
        'modifier_rule',
      ],
      [
        'spell_ss_lifegift',
        'you gain a + {n:int} enhancement bonus to your durability',
        'modifier_rule',
      ],
      [
        'spell_ss_blood_calls_extra',
        'any extra damage is not limited by your hit points',
        'modifier_rule',
      ],
      [
        'spell_ss_exsanguinate',
        'if the target is injured , it takes damage equal to half your maximum hit points',
        'modifier_rule',
      ],
      [
        'spell_ss_bloodfuel_extra',
        'if you do , the spell deals {dice:dice} extra damage when it deals damage for the first time',
        'modifier_rule',
      ],
      [
        'spell_ss_bloodfuel_lose_tag',
        'in addition , the spell loses the life tag if it had that tag',
        'modifier_rule',
      ],
      ['spell_ss_bloodfuel_hp', 'however , you also lose {n:int} hit points', 'resource_economy'],
      [
        'spell_ss_hp_loss_attack',
        'whether the attack hits or misses , you lose hit points equal to [half: half] your power',
        'resource_economy',
      ],
      [
        'spell_ss_hp_loss_alt',
        'alternately , you can increase this hit point loss to be equal to half your maximum hit points',
        'resource_economy',
      ],
      [
        'spell_ss_lifebomb_surge',
        'when you cast this spell , your life energy begins to surge',
        'modifier_rule',
      ],
      [
        'spell_ss_corpse_choose',
        'choose {n:int} {size:areaSize} or larger unattended corpse within {range:rangeBand} range',
        'non_combat_utility',
      ],
      ['spell_ss_corpse_destroy', 'the corpse is also destroyed', 'non_combat_utility'],
      ['spell_ss_withering_body', "as a condition , the target's body withers", 'modifier_rule'],
      [
        'spell_ss_withering_pen',
        'it takes a - {n:int} penalty to its {def1:defense} defense',
        'modifier_rule',
      ],
      [
        'spell_ss_withering_inc',
        'whenever it suffers {art:a|an} injury , this penalty increases by {n:int}',
        'modifier_rule',
      ],
      [
        'spell_ss_withering_stack',
        'this stacks up to a maximum total penalty of - {n:int}',
        'modifier_rule',
      ],
      [
        'spell_ss_withering_alt',
        'the penalty increases whenever the target takes damage , rather than whenever it suffers an injury',
        'modifier_rule',
      ],
      [
        'spell_ss_retrib_lifebond',
        'whenever an enemy within a {size:areaSize} radius emanation from you causes you to suffer an injury , make [art: a] reactive attack vs . {def1:defense} against it',
        'modifier_rule',
      ],
      [
        'spell_ss_lifesense_gain',
        'you gain {sense:lifesense|lifesight} with a {feet:int} foot range , allowing you to {verb:sense|see} [loc: the location of] living things without light',
        'non_combat_utility',
      ],
      [
        'spell_ss_lifesense_inc',
        'if you already have lifesense , the range of your lifesense increases by {feet:int} feet',
        'non_combat_utility',
      ],
      [
        'spell_ss_vital_regen_eot',
        'at the end of its turn , if the target does not have a stamina penalty , it automatically removes {n:int} of its vital wounds',
        'resource_economy',
      ],
      [
        'spell_ss_vital_regen_stop',
        'it can choose to stop this regeneration if it is conscious , but the regeneration happens automatically if it is unconscious due to vital wounds',
        'resource_economy',
      ],
      [
        'spell_ss_vital_regen_stam',
        'for each vital wound removed in this way , it reduces its stamina by {n:int}',
        'resource_economy',
      ],
      [
        'spell_ss_siphon_choose',
        'choose {n:int} of the {m:int} defenses : armor , brawn , fortitude , reflex , or mental',
        'modifier_rule',
      ],
      [
        'spell_ss_siphon_bonus',
        'then , you briefly gain a + {n:int} bonus to that defense',
        'modifier_rule',
      ],
      [
        'spell_ss_siphon_pen',
        'the target briefly takes a - {n:int} penalty to the chosen defense',
        'modifier_rule',
      ],
    ] as const
  ).map(([id, tpl, domain]) => dom(id, tpl, domain)),
  sus('spell_ss_enhance_minor', 'you can enhance your magic as a minor action', 'on_sustain'),
  sus(
    'spell_ss_enhance_trigger',
    'whenever you cast a non-attunable spell , you can activate this effect as a minor action',
    'on_sustain',
  ),
  sus(
    'spell_ss_enhance_echo',
    'if you do , the spell repeats at the start of your next turn',
    'start_of_turn',
  ),
  sus(
    'spell_ss_spellseal_dismiss',
    'when the target fails to cast a spell in this way , this ability is dismissed , and the target becomes immune to this spell until it finishes a short rest',
    'on_sustain',
    true,
  ),
  sus(
    'spell_ss_arcane_fuel_half',
    'whenever you cast or sustain this spell , you briefly take half damage from magical effects',
    'on_cast_or_sustain',
  ),
  sus(
    'spell_ss_backlash_end',
    'after it takes damage in this way , this effect ends',
    'on_sustain',
    true,
  ),
  pat(
    'spell_ss_higher_power_basis',
    'you [can: can] use the higher of your magical power and [hasYour: your] mundane power to determine your damage with {kind:the|strikes} [k2: weapon] [k3: strike] [k4: using that weapon]',
    () => ({ kind: 'higher_power_basis' }),
    { priorityGroup: 'higher_power_basis', priority: 15 },
  ),
  pat(
    'spell_ss_enhance_focus_hone',
    'if you do , you become focused and honed for the rest of that turn',
    () => ({ kind: 'self_effect_pair', effects: ['focused', 'honed'], duration: 'brief' }),
  ),
  pat(
    'spell_ss_dim_lock_create',
    'this spell creates a dimensional lock in a {size:areaSize} radius zone from your location',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone' }),
  ),
  pat(
    'spell_ss_reflect_no_red',
    'the attacker cannot choose to reduce its accuracy or damage against itself',
    () => ({ kind: 'clause_annotation', tag: 'redirect_no_reduce_note' }),
  ),
  pat(
    'spell_ss_arcane_fuel_buff',
    '{when:whenever|when} you take damage from a magical ability during this effect , you become briefly {eff:effect}',
    (m) => ({
      kind: 'self_effect',
      effect: strCapture(m, 'eff') as 'empowered' | 'maximized',
      duration: 'brief',
    }),
  ),
  pat(
    'spell_ss_backlash_dmg',
    "if it uses a magical ability as a standard action or elite action , it takes {dice:dice} damage + power , plus extra damage equal to half the target's magical power",
    (m) => ({
      kind: 'damage_formula',
      formula: { dice: parseDiceToken(strCapture(m, 'dice')), powerFactor: 1 },
    }),
  ),
  pat(
    'spell_ss_conc_heal',
    'when a creature drinks the potion , it regains {dice:dice} hit points + power and spends {stam:int} stamina',
    (m) => ({
      kind: 'heal_clause',
      targetScope: 'ally',
      dice: parseDiceToken(strCapture(m, 'dice')),
      powerMultiplier: 1,
    }),
  ),
  pat(
    'spell_ss_conc_cleanse',
    'in addition , it removes all poisons affecting it and becomes briefly immune to poisons',
    () => ({ kind: 'cleanse_clause', count: 1, targetScope: 'ally' }),
  ),
  pat('spell_ss_remedy_choose', 'choose yourself or an ally you touch', () => ({
    kind: 'ally_boon_target',
    targetScope: 'self_and_allies',
  })),
  pat('spell_ss_remedy_remove', 'the target removes {count:int} of its vital wounds', () => ({
    kind: 'cleanse_clause',
    count: 1,
    targetScope: 'ally',
  })),
  pat(
    'spell_ss_regen_fungus',
    'at the end of your turn , fungus grows rapidly in your body to close your wounds , causing you to regain {dice:dice} hit points',
    (m) => ({
      kind: 'heal_clause',
      targetScope: 'self',
      dice: parseDiceToken(strCapture(m, 'dice')),
      powerMultiplier: 0,
      self: true,
    }),
  ),
  pat(
    'spell_ss_goodberries_heal',
    'if it does , it regains {dice:dice} hit points and reduces its stamina by {stam:int}',
    (m) => ({
      kind: 'heal_clause',
      targetScope: 'ally',
      dice: parseDiceToken(strCapture(m, 'dice')),
      powerMultiplier: 0,
    }),
  ),
  pat(
    'spell_ss_bloom_choose',
    'choose a {size:areaSize} grounded zone within {range:rangeBand} range',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone' }),
  ),
  pat('spell_ss_bloom_flower', 'a flower begins to grow in the center of the area', () => ({
    kind: 'zone_barrier_spec',
    barrierKind: 'zone',
  })),
  pat(
    'spell_ss_circle_inscribe',
    'you inscribe a circle in a {size:areaSize} radius zone from {src:you|your} [loc: location]',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone' }),
  ),
  pat(
    'spell_ss_sanguine_link',
    "[hasDmg: {dice:dice} damage + power , and] the target's blood becomes linked to yours as a condition",
    () => ({ kind: 'unmodeled_domain', domain: 'modifier_rule' }),
    { priorityGroup: 'damage_per_power', priority: 15 },
  ),
  pat(
    'spell_ss_dmg_again_p',
    '{dice:dice} damage + [half: half] power again',
    (m) => ({
      kind: 'damage_formula',
      formula: { dice: parseDiceToken(strCapture(m, 'dice')) },
    }),
    { priorityGroup: 'damage_per_power', priority: 13 },
  ),
  pat(
    'spell_ss_dmg_again_ex',
    '{dice:dice} damage plus {ex:dice} per {per:int} power again',
    (m) => ({ kind: 'damage_formula', formula: { dice: parseDiceToken(strCapture(m, 'dice')) } }),
    { priorityGroup: 'damage_per_power', priority: 14 },
  ),
  pat(
    'spell_ss_blood_calls',
    'if the target is injured , {subj:it|if} takes {dice:dice} damage plus {ex:dice} per {per:int} power , up to a maximum total damage equal to half your maximum hit points',
    (m) => ({
      kind: 'damage_formula',
      formula: {
        dice: parseDiceToken(strCapture(m, 'dice')),
        powerPerDie: { die: parseDiceToken(strCapture(m, 'ex')), powerPer: intCapture(m, 'per') },
      },
    }),
  ),
  pat(
    'spell_ss_sanguine_tick',
    'at the end of each of your subsequent turns , if you lost hit points since your last turn , the target takes {dice:dice} damage {op:+|plus} [ex: {exDice:dice} per {per:int}] power',
    (m) => ({ kind: 'damage_formula', formula: { dice: parseDiceToken(strCapture(m, 'dice')) } }),
  ),
];
