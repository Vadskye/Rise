/**
 * Spell item/weapon/armor/shield creation, enhancement buffs & senses, and
 * illusion/charm/compulsion/amnesia/fear/mind clause patterns (Layer 3, pure).
 * Combined into a single validated registry in `parser/clause_patterns.ts`.
 */

import type { PatternDef } from '@src/compiler/pattern_dsl';
import {
  intCapture,
  parseDiceToken,
  pat,
  strCapture,
  toRiseDefense,
  type ParsedClauseItem,
} from '@src/compiler/parser/patterns/shared';

/** Spell creation, enhancement/sense buff, and illusion/mental pattern definitions. */
export const SPELL_CREATION_MENTAL_PATTERNS: readonly PatternDef<ParsedClauseItem>[] = [
  // --- Item / weapon / armor / shield creation & dismissal ---
  pat(
    'spell_create_weapon_shield_armor_prof',
    'you can create any one weapon , shield , or body armor that you are proficient with',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'summon_companion',
    }),
  ),
  pat(
    'spell_create_item_placement_choice',
    'you can choose whether the item appears in your hand , on your body fully donned , or on the ground at your feet',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'non_combat_utility',
    }),
  ),
  pat('spell_create_item_disappears_on_end', "it disappears when this spell's effect ends", () => ({
    kind: 'sustain_trigger_spec',
    phase: 'on_sustain',
    dismissOnUse: true,
  })),
  pat(
    'spell_create_attune_multiple_items',
    'you can attune to this spell any number of times , creating a different item each time',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'summon_companion',
    }),
  ),
  pat(
    'spell_create_attune_ends_no_loe',
    'if you spend {mins:int} consecutive minutes without line of effect to the item , your attunement to that item ends and it disappears',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_sustain',
      dismissOutOfRange: true,
    }),
  ),
  pat(
    'spell_mystic_forge_magical_no_material',
    'the item you create is magical , but cannot be made from any special material',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'non_combat_utility',
    }),
  ),
  pat(
    'spell_mystic_forge_choose_property',
    'when you learn this spell , you choose a single magic weapon or armor property with a rank no higher than your spellcasting rank with this spell',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'non_combat_utility',
    }),
  ),
  pat(
    'spell_mystic_forge_has_property',
    'if you create an item that the property can be applied to , the item has that property',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'non_combat_utility',
    }),
  ),
  pat(
    'spell_mystic_forge_rank_new_property',
    'whenever your spellcasting rank with this spell increases , you can choose a new magic property',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'non_combat_utility',
    }),
  ),
  pat(
    'spell_instant_shield_activate_start',
    'at the start of your turn , you can choose to activate this spell as a free action',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'start_of_turn',
    }),
  ),
  pat(
    'spell_instant_shield_create_in_hand',
    'when you do , you create a shield that you are proficient with in {count:int} free hand',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'summon_companion',
    }),
  ),
  pat(
    'spell_instant_shield_type_spiked',
    'the shield can be a standard shield or tower shield , and you can choose whether it is spiked',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'non_combat_utility',
    }),
  ),
  pat(
    'spell_instant_shield_auto_strapped',
    'it is automatically strapped to your arm and cannot be detached',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'non_combat_utility',
    }),
  ),
  pat(
    'spell_instant_shield_hand_occupied',
    'this allows you to use it immediately , but prevents you from using that hand for any other purpose',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'non_combat_utility',
    }),
  ),
  pat(
    'spell_instant_shield_disappears_next_turn',
    'the shield automatically disappears at the start of your next turn , but you can summon it as long as this ability lasts',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'start_of_turn',
    }),
  ),
  pat('spell_shieldwall_activate_minor', 'you can activate this effect as a minor action', () => ({
    kind: 'sustain_trigger_spec',
    phase: 'on_cast_or_sustain',
  })),
  pat(
    'spell_shieldwall_end_attune_create_wall',
    'when you do , your attunement to this effect ends and you briefly create a wall of indestructible shields around you',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
    }),
  ),
  pat(
    'spell_shieldwall_cover_all_attacks',
    'the shields give you cover against all attacks',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'modifier_rule',
    }),
  ),
  pat(
    'spell_icecraft_choose_water_pool',
    'choose {count:int} pool of unattended , nonmagical water within {range:rangeBand} range',
    () => ({
      kind: 'clause_annotation',
      tag: 'choose_target_note',
    }),
  ),
  pat(
    'spell_icecraft_creates_items',
    'this spell creates up to {count:int} weapons , suits of body armor , or shields from the target pool of water',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'summon_companion',
    }),
  ),
  pat(
    'spell_icecraft_rank_limit',
    'its rank cannot exceed your spellcasting rank with this spell',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'non_combat_utility',
    }),
  ),
  pat(
    'spell_icecraft_pool_size',
    'the pool of water targeted must be at least as large as the largest item you create',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'non_combat_utility',
    }),
  ),
  pat(
    'spell_icecraft_cold_tag_exception',
    'an item created with this spell functions like a normal item of its type , with {count:int} exceptions : any strikes made with a weapon created with this ability have the {element:element} tag',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'modifier_rule',
    }),
  ),
  pat(
    'spell_icecraft_armor_fire_resist',
    'any creature wearing body armor created with this ability is resistant to {element:element} attacks',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'damage_reduction',
    }),
  ),
  pat(
    'spell_icecraft_fire_temp_destroyed',
    'whenever a creature using items from this ability is injured by a {element:element} attack , all of their items from this ability are temporarily destroyed',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_sustain',
    }),
  ),
  pat(
    'spell_icecraft_recreated_next_turn',
    "the items are recreated in the same location at the end of that creature's next turn",
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'end_of_turn',
    }),
  ),
  pat(
    'spell_icecraft_spend_as_crystal',
    'if you are using an item created with this spell , you can spend it as if it were an ice crystal',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_sustain',
      iceCrystalDelta: -1,
    }),
  ),
  pat('spell_icecraft_destroys_item', 'this destroys the item', () => ({
    kind: 'sustain_trigger_spec',
    phase: 'on_sustain',
    dismissOnUse: true,
  })),

  // --- Enhancement buffs, defenses & senses ---
  pat(
    'spell_enhance_distant_spells_range',
    'you gain a + {feet:int} foot enhancement bonus to the range of all of your ranged spells',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'modifier_rule',
    }),
  ),
  pat(
    'spell_enhance_distant_spells_feet_note',
    'this does not affect spells that do not have a range listed in feet',
    () => ({
      kind: 'clause_annotation',
      tag: 'choose_target_note',
    }),
  ),
  pat(
    'spell_sense_gain_blindsense_or_sight',
    '[hasAlso: in addition ,] you gain {sense:blindsense|blindsight} with a {feet:int} foot range , allowing you to {verb:sense|see} [hasObj: your surroundings] without light',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'modifier_rule',
    }),
    { priorityGroup: 'sense_gain', priority: 10 },
  ),
  pat(
    'spell_sense_existing_increase',
    'if you already have {sense:blindsense|blindsight} , the range of your {sense2:blindsense|blindsight} increases by {feet:int} feet',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'modifier_rule',
    }),
  ),
  pat(
    'spell_enhance_all_defenses',
    'you gain a + {bonus:int} enhancement bonus to all defenses',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'modifier_rule',
    }),
  ),
  pat(
    'spell_enhance_two_defenses_while_swimming',
    '[hasSwim: while swimming ,] you gain a + {bonus:int} enhancement bonus to your {def1:defense} and {def2:defense} defenses [hasRes: , and you are resistant to {element:element} abilities]',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'modifier_rule',
    }),
  ),
  pat(
    'spell_enhance_vital_rolls_only',
    'you gain a + {bonus:int} enhancement bonus to [hasYour: your] vital rolls [hasCond: and are unaffected by conditions]',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'modifier_rule',
    }),
  ),
  pat(
    'spell_enhance_defense_and_vital_rolls',
    'you gain a + {bonus:int} enhancement bonus to your {def:defense} defense and [hasYour: your] vital rolls',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'modifier_rule',
    }),
    { priorityGroup: 'enhance_defense_bonus', priority: 10 },
  ),
  pat(
    'spell_enhance_defense_and_element_resist',
    'you gain a + {bonus:int} enhancement bonus to your {def:defense} defense , and you are resistant to {element:element} attacks',
    (m) => ({
      kind: 'damage_reduction_spec',
      defenseModifiers: [
        {
          defense: toRiseDefense(strCapture(m, 'def')),
          value: intCapture(m, 'bonus'),
          sourceKind: 'enhancement',
        },
      ],
      taggedEffects: [{ effectId: 'resistant', targetTag: strCapture(m, 'element').toLowerCase() }],
    }),
    { priorityGroup: 'enhance_defense_bonus', priority: 11 },
  ),
  pat(
    'spell_enhance_defenses_vs_magical',
    'you gain a + {bonus:int} enhancement bonus to your defenses against magical effects',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'modifier_rule',
    }),
  ),
  pat(
    'spell_enhance_acc_metallic_weapons',
    'you gain a + {bonus:int} enhancement bonus to accuracy with strikes you make using metallic weapons against metallic targets',
    () => ({
      kind: 'clause_annotation',
      tag: 'conditional_accuracy_bonus',
      accuracyModifier: 1,
    }),
    { priorityGroup: 'enhance_acc_bonus', priority: 12 },
  ),
  pat(
    'spell_enhance_acc_bare',
    'you gain a + {bonus:int} enhancement bonus to accuracy',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'conditional_accuracy_bonus',
      accuracyModifier: intCapture(m, 'bonus'),
    }),
    { priorityGroup: 'enhance_acc_bonus', priority: 10 },
  ),
  pat(
    'spell_vuln_element_abilities',
    'however , you are [hasAlso: also] vulnerable to {element:element} abilities',
    (m) => ({
      kind: 'damage_reduction_spec',
      taggedEffects: [
        { effectId: 'vulnerable', targetTag: strCapture(m, 'element').toLowerCase() },
      ],
    }),
  ),
  pat(
    'spell_penalty_defense_however',
    'however , you also take a - {penalty:int} penalty to your {def:defense} defense',
    (m) => ({
      kind: 'damage_reduction_spec',
      defenseModifiers: [
        {
          defense: toRiseDefense(strCapture(m, 'def')),
          value: -intCapture(m, 'penalty'),
          sourceKind: 'condition',
        },
      ],
    }),
  ),
  pat(
    'spell_divine_power_minor_infuse',
    'you can become infused with divine power as a minor action',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_cast_or_sustain',
    }),
  ),
  pat(
    'spell_divine_power_extra_damage',
    'when you do , you deal {dice:dice} extra damage this turn',
    (m) => ({
      kind: 'damage_formula',
      formula: {
        dice: parseDiceToken(strCapture(m, 'dice')),
      },
    }),
  ),
  pat(
    'spell_immune_compulsion_emotion',
    'you are immune to compulsion and emotion attacks',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'illusion_or_social',
    }),
  ),
  pat(
    'spell_shadowsight_low_light_awareness',
    'you gain low-light vision and a + {bonus:int} enhancement bonus to awareness',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'non_combat_utility',
    }),
  ),
  pat(
    'spell_absorb_magic_negate_next',
    'in addition , the next time a magical attack beats your defenses , it has no effect on you',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'damage_reduction',
    }),
  ),
  pat(
    'spell_absorb_magic_after_n',
    "after you negate {count:int} attacks in this way , this spell's effect ends",
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_sustain',
      dismissOnUse: true,
    }),
  ),

  // --- Illusion, charm, compulsion, amnesia, fear & mind clauses ---
  pat(
    'spell_amnesia_forgets_events',
    "when the effect ends , the target forgets all events that transpired during the spell's duration",
    () => ({
      kind: 'unmodeled_domain',
      domain: 'illusion_or_social',
    }),
  ),
  pat(
    'spell_amnesia_waking_daydream',
    'it becomes aware of its surroundings as if waking up from a daydream',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'illusion_or_social',
    }),
  ),
  pat(
    'spell_amnesia_not_aware_magical_influence',
    'the target is not directly aware of any magical influence on its mind , though unusually paranoid or perceptive creatures may deduce that their minds were affected',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'illusion_or_social',
    }),
  ),
  pat('spell_calm_emotions_calmed', 'the target has its emotions calmed', () => ({
    kind: 'unmodeled_domain',
    domain: 'illusion_or_social',
  })),
  pat(
    'spell_calm_emotions_suppress_other',
    'the effects of all other emotion abilities on it are suppressed',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'dispel_suppress',
    }),
  ),
  pat(
    'spell_calm_emotions_no_violent_actions',
    'it cannot take violent actions ( although it can defend itself ) or do anything destructive',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'illusion_or_social',
    }),
  ),
  pat(
    'spell_calm_emotions_dismissed_danger',
    'if the target is harmed or feels that it is in danger , this effect is dismissed',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'illusion_or_social',
    }),
  ),
  pat(
    'spell_calm_emotions_harm_subjective',
    'harming the target is not limited to dealing it damage , but also includes causing it significant subjective discomfort',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'illusion_or_social',
    }),
  ),
  pat(
    'spell_calm_emotions_only_harmed',
    'the effect is only dismissed if the target is harmed , not merely if it feels in danger',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'illusion_or_social',
    }),
  ),
  pat(
    'spell_mental_clarity_resistant',
    'each target is resistant to compulsion and emotion effects',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'illusion_or_social',
    }),
  ),
  pat(
    'spell_mental_clarity_auto_remove',
    'in addition , at the end of its turn , it automatically removes {count:int} condition from a compulsion or emotion effect',
    (m) => ({
      kind: 'cleanse_clause',
      count: intCapture(m, 'count'),
      isConditional: true,
      cleanseMode: 'auto_by_tag',
      tags: ['compulsion', 'emotion'],
    }),
  ),
  pat(
    'spell_curse_anxiety_becomes',
    'the target becomes anxious until it finishes a short rest',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'illusion_or_social',
    }),
  ),
  pat(
    'spell_curse_anxiety_frightened_on_injure',
    'whenever a creature injures the target , it becomes frightened by that creature until this effect ends',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'illusion_or_social',
    }),
  ),
  pat(
    'spell_curse_anxiety_source_defeated',
    'as normal , the target stops being frightened if the source of its fear is defeated , but this does not remove the anxiety',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'illusion_or_social',
    }),
  ),
  pat(
    'spell_compulsion_sympathetic_include_self',
    'whenever you use a compulsion or emotion ability that makes an attack , you can choose to include yourself as a target',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'illusion_or_social',
    }),
  ),
  pat(
    'spell_compulsion_sympathetic_auto_hit',
    'if you do , the attack automatically hits you',
    () => ({
      kind: 'clause_annotation',
      tag: 'choose_target_note',
    }),
  ),
  pat(
    'spell_compulsion_sympathetic_acc_bonus',
    'as long as you are not immune to the ability or any part of its effects , this grants you a + {bonus:int} enhancement bonus to accuracy with that ability against its other targets',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'conditional_accuracy_bonus',
      accuracyModifier: intCapture(m, 'bonus'),
    }),
  ),
  pat(
    'spell_compulsion_dance_penalty',
    'at the end of its turn , if the target did not dance during that turn , it takes a - {penalty:int} penalty to its defenses as the compulsion intensifies',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'illusion_or_social',
    }),
  ),
  pat(
    'spell_compulsion_dance_stacks_max',
    'this penalty stacks each turn up to a maximum of - {max:int}',
    () => ({
      kind: 'clause_annotation',
      tag: 'target_defense_penalty',
    }),
  ),
  pat(
    'spell_compulsion_dance_reset',
    'when the target dances , it resets its penalties to {value:int}',
    () => ({
      kind: 'clause_annotation',
      tag: 'choose_target_note',
    }),
  ),
  pat(
    'spell_compulsion_dance_increase',
    'the penalty for not dancing increases to - {penalty:int}',
    () => ({
      kind: 'clause_annotation',
      tag: 'target_defense_penalty',
    }),
  ),
  pat(
    'spell_dominate_person_attack',
    'make an attack vs . mental against up to {count:int} humanoid creatures within {range:rangeBand} range',
    () => ({
      kind: 'attack_single',
      defenses: ['mental'],
      range: 'medium',
    }),
    { priorityGroup: 'attack_vs', priority: 10 },
  ),
  pat(
    'spell_dominate_unconscious_attune',
    'if the target is currently unconscious due to vital wounds and is not elite , you can choose to attune to this ability',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'illusion_or_social',
    }),
  ),
  pat(
    'spell_dominate_one_creature_limit',
    'this attunement only allows you to control {count:int} creature , not each target of this spell , and you can only attune to this effect once',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'illusion_or_social',
    }),
  ),
  pat(
    'spell_nyctophobia_condition',
    'the target becomes afraid of the dark as a condition',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'illusion_or_social',
    }),
  ),
  pat(
    'spell_nyctophobia_shadowed_frightened',
    'while it is shadowed and injured , it is frightened of all creatures',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'illusion_or_social',
    }),
  ),
  pat(
    'spell_whispers_shadowed_frightened',
    'at the end of its next turn , if it is shadowed , it becomes briefly frightened by all creatures',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'illusion_or_social',
    }),
  ),
  pat(
    'spell_fearsome_cloak_failure_chance',
    'in addition , all attacks against you briefly have a {pct:int} % failure chance',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'modifier_rule',
    }),
  ),
  pat(
    'spell_echoing_fearful_awe_repeat',
    'at the start of your next turn , this attack repeats in the same area',
    () => ({
      kind: 'hazard_repeat_spec',
      mode: 'next_turn_repeat',
    }),
  ),
  pat(
    'spell_mind_scour_damage_def_penalty',
    '{dice:dice} damage + power , and the target briefly takes a - {penalty:int} penalty to its {def:defense} defense',
    (m) => ({
      kind: 'damage_formula',
      formula: {
        dice: parseDiceToken(strCapture(m, 'dice')),
        powerFactor: 1,
      },
    }),
    { priorityGroup: 'damage_per_power', priority: 14 },
  ),
  pat(
    'spell_chromatic_orb_random_effect',
    '{dice1:dice} [hasD2: + {dice2:dice}] damage , and the target briefly suffers {count:int} of the following effects , chosen randomly : dazzled , frightened by you , goaded by you , or - {penalty:int} reflex defense',
    (m) => ({
      kind: 'damage_formula',
      formula: {
        dice: parseDiceToken(strCapture(m, 'dice1')),
        ...(m.flags.hasD2 ? { extraDice: parseDiceToken(strCapture(m, 'dice2')) } : {}),
      },
    }),
    { priorityGroup: 'damage_per_power', priority: 16 },
  ),
  pat(
    'spell_cleansing_no_compulsion_emotion',
    'this cannot remove conditions caused by compulsion or emotion abilities',
    () => ({
      kind: 'clause_annotation',
      tag: 'choose_target_note',
    }),
  ),
  pat(
    'spell_second_mind_choose_sustain',
    'choose a magical ability you are currently sustaining that requires either a free action or a minor action to sustain',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_sustain',
    }),
  ),
  pat(
    'spell_second_mind_auto_sustain',
    'that ability is automatically sustained as long as this effect lasts',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_sustain',
    }),
  ),
  pat(
    'spell_second_mind_longer_than_5',
    'this can allow you to sustain that ability for longer than {mins:int} minutes',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'non_combat_utility',
    }),
  ),
  pat(
    'spell_second_mind_ends_after_10',
    'however , the ability automatically ends after {mins:int} minutes , ending your attunement to this spell',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_sustain',
      dismissOnUse: true,
    }),
  ),
  pat(
    'spell_second_mind_no_new_choices',
    'automatically sustaining an ability with this spell does not allow you to make any new choices , such as giving summoned creatures new instructions',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'non_combat_utility',
    }),
  ),
  pat(
    'spell_second_mind_same_choice',
    'instead , you always make the same choice you made the last time you manually sustained the effect',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'non_combat_utility',
    }),
  ),
  pat(
    'spell_second_mind_manual_still',
    'you can still manually sustain the ability to change your choices while this spell is active',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'non_combat_utility',
    }),
  ),
];
