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
} from '@src/compiler/parser/patterns/shared';

/** Spell sustain/attune, healing, cleanse, and remaining cantrip pattern definitions. */
export const SPELL_SUPPORT_SUSTAIN_PATTERNS: readonly PatternDef<ParsedClauseItem>[] = [
  // --- Sustain / attune maintenance & dismissal ---
  pat(
    'spell_sustain_half_damage_all',
    'whenever you cast or sustain this spell , you briefly take half damage from all sources',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_cast_or_sustain',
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
];
