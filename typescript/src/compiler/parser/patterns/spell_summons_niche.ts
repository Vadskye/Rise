/**
 * Spell summon/companion, illusion/charm/compulsion/fear, skill/utility, and
 * sphere-specific long-tail patterns (Layer 3, pure).
 * Combined into a single validated registry in `parser/clause_patterns.ts`.
 */

import type { PatternDef } from '@src/compiler/pattern_dsl';
import { intCapture, pat, type ParsedClauseItem } from '@src/compiler/parser/patterns/shared';

/** Spell summon, illusion/social, environmental, skill, and long-tail pattern definitions. */
export const SPELL_SUMMON_NICHE_PATTERNS: readonly PatternDef<ParsedClauseItem>[] = [
  // --- Summons / constructs / companions / potions / conjurations ---
  pat(
    'spell_potion_create_in_vial',
    'you create a potion in an empty vial or similar container within {range:rangeBand} range',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'summon_companion',
    }),
  ),
  pat(
    'spell_potion_drink_standard_free_hand',
    'a creature can drink the potion as a standard action using a free hand',
    () => ({
      kind: 'spatial_rider',
      rider: { kind: 'drink_potion_free_hand' },
    }),
  ),
  pat(
    'spell_conjure_metal_equipment',
    'you can create any weapon , shield , or body armor that you are proficient with , and which would normally be made of metal',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'summon_companion',
    }),
  ),
  pat(
    'spell_conjure_shield_not_strapped',
    'conjuring a shield in this way does not automatically strap it to your arm , so you must still spend the normal action to don it',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'summon_companion',
    }),
  ),
  pat(
    'spell_conjure_ballista_bolt',
    'when you cast this spell , you create a ballista bolt in midair within your space and choose a target within {range:rangeBand} range',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'summon_companion',
    }),
  ),
  pat(
    'spell_conjure_greataxe_midair',
    'when you cast this spell , you create a greataxe in midair within your space',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'summon_companion',
    }),
  ),

  // --- Illusions, charm, compulsion, fear, domination ---
  pat('spell_social_charmed_by_you', 'the target is charmed by you', () => ({
    kind: 'unmodeled_domain',
    domain: 'illusion_or_social',
  })),
  pat(
    'spell_social_dominated_attunement',
    'when you do , it becomes dominated by you for the duration of that attunement',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'illusion_or_social',
    }),
  ),
  pat(
    'spell_social_compelled_to_dance',
    'as a condition , the target is compelled to dance',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'illusion_or_social',
    }),
  ),
  pat(
    'spell_social_spend_move_to_dance',
    'it can spend a move action to dance , if it is physically capable of dancing',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'illusion_or_social',
    }),
  ),
  pat(
    'spell_social_injured_compelled_nothing',
    'if the target is injured , it is compelled to spend its next standard action doing nothing at all',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'illusion_or_social',
    }),
  ),
  pat(
    'spell_social_injured_compelled_self_strike',
    'if the target is injured , it is compelled to make a strike against itself using its next standard action',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'illusion_or_social',
    }),
  ),
  pat(
    'spell_illusion_only_real_creature',
    'it believes that it is the only real creature , and the rest of the world is an illusion',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'illusion_or_social',
    }),
  ),
  pat(
    'spell_illusion_wander_aimlessly',
    'it may wander aimlessly , but generally takes no action to defend itself or attack others',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'illusion_or_social',
    }),
  ),
  pat(
    'spell_illusion_partially_unaware',
    'this generally means it is at least partially unaware of any attacks against it',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'illusion_or_social',
    }),
  ),
  pat(
    'spell_illusion_broken_on_harm',
    'if it takes any damage or is otherwise harmed , including significant subjective discomfort , this effect is automatically broken',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'illusion_or_social',
    }),
  ),
  pat(
    'spell_illusion_no_defense_vs_visual_immune',
    'this ability provides no defensive benefit against creatures immune to visual abilities',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'illusion_or_social',
    }),
  ),
  pat(
    'spell_social_sleep_no_remove_combat',
    'this generally will not remove it from combat or high pressure social situations , and it will generally take the time to find a convenient place to sleep rather than simply dropping asleep in the middle of a room',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'illusion_or_social',
    }),
  ),
  pat(
    'spell_social_sleep_awakened',
    'while asleep , the target can be awakened normally , such as by hearing loud noises or being shaken awake',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'illusion_or_social',
    }),
  ),

  // --- Non-combat skill buffs & utility ---
  pat(
    'spell_utility_trained_skill_fallback',
    'otherwise , you are treated as being trained in that skill',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'non_combat_utility',
    }),
  ),
  pat(
    'spell_utility_skill_bonus_1word',
    'if you have {skill:flexibility|persuasion|intimidate|medicine|stealth|awareness|athletics|lore|crafting|trickery|survival|arcana|religion|nature} as a trained skill , you gain a + {bonus:int} enhancement bonus to it',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'non_combat_utility',
    }),
  ),
  pat(
    'spell_utility_skill_bonus_creature_handling',
    'if you have creature handling as a trained skill , you gain a + {bonus:int} enhancement bonus to it',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'non_combat_utility',
    }),
  ),
  pat(
    'spell_utility_skill_bonus_sleight_of_hand',
    'if you have sleight of hand as a trained skill , you gain a + {bonus:int} enhancement bonus to it',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'non_combat_utility',
    }),
  ),
  pat('spell_utility_curse_duration', 'the effect lasts until the curse is removed', () => ({
    kind: 'unmodeled_domain',
    domain: 'non_combat_utility',
  })),

  // --- Environmental bonuses, prerequisites, and common sphere long-tail ---
  pat('spell_prereq_blooded', 'you must be blooded to cast this spell', () => ({
    kind: 'casting_meta',
    environmentalPrereq: 'blooded',
  })),
  pat('spell_prereq_no_verbal', 'this spell has no verbal components', () => ({
    kind: 'casting_meta',
    noSomatic: false,
  })),
  pat(
    'spell_prereq_tight_tunnels',
    'this means you cannot cast this spell in tight tunnels',
    () => ({
      kind: 'casting_meta',
      environmentalPrereq: 'no_tight_tunnels',
    }),
  ),
  pat(
    'spell_prereq_midair_cast',
    'cost : you must be midair and at least {feet:int} feet away from solid ground to cast this spell',
    () => ({
      kind: 'casting_meta',
      environmentalPrereq: 'midair',
    }),
  ),
  pat(
    'spell_acc_bonus_grounded_on_stone',
    'you gain a + {bonus:int} accuracy bonus if you are grounded on stone',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'conditional_accuracy_bonus',
      accuracyModifier: intCapture(m, 'bonus'),
    }),
  ),
  pat(
    'spell_acc_bonus_undergrowth',
    'you gain a + {bonus:int} accuracy bonus against each target that is in undergrowth',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'conditional_accuracy_bonus',
      accuracyModifier: intCapture(m, 'bonus'),
    }),
  ),
  pat(
    'spell_acc_bonus_metallic',
    'if the target is metallic or used a metallic weapon to make the attack , you gain a + {bonus:int} accuracy bonus with this attack',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'conditional_accuracy_bonus',
      accuracyModifier: intCapture(m, 'bonus'),
    }),
  ),
  pat(
    'spell_acc_bonus_native_water',
    'you gain a + {bonus:int} accuracy bonus if the target is native to water , which is typically true for creatures with a swim speed and no walk speed',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'conditional_accuracy_bonus',
      accuracyModifier: intCapture(m, 'bonus'),
    }),
  ),
  pat('spell_chains_count', 'this {kind:attack|strike} chains {times:once|twice}', () => ({
    kind: 'clause_annotation',
    tag: 'choose_target_note',
  })),
  pat('spell_chains_up_to_n', 'this attack can chain {count:int} times', () => ({
    kind: 'clause_annotation',
    tag: 'choose_target_note',
  })),
  pat(
    'spell_chains_extra_distance_between',
    'your abilities that chain can travel an extra {feet:int} feet between each chain',
    () => ({
      kind: 'clause_annotation',
      tag: 'choose_target_note',
    }),
  ),
  pat(
    'spell_chains_one_additional',
    'your abilities that chain can chain {count:int} additional time',
    () => ({
      kind: 'clause_annotation',
      tag: 'choose_target_note',
    }),
  ),
  pat(
    'spell_chains_not_non_chaining',
    'this does not affect abilities that do not already chain',
    () => ({
      kind: 'clause_annotation',
      tag: 'choose_target_note',
    }),
  ),
  pat(
    'spell_chains_metallic_extra_dist',
    'in addition , the chain can travel an additional {feet:int} feet to reach metallic targets',
    () => ({
      kind: 'clause_annotation',
      tag: 'choose_target_note',
    }),
  ),
  pat(
    'spell_attack_short_rest_immune',
    'after you attack a creature this way , it becomes immune to this attack from you until it finishes a short rest',
    () => ({
      kind: 'clause_annotation',
      tag: 'once_per_turn_per_target',
    }),
  ),
  pat('spell_attack_no_extra_damage', 'any extra damage does not apply to this attack', () => ({
    kind: 'clause_annotation',
    tag: 'not_doubled_note',
  })),
  pat(
    'spell_attack_fails_no_magic',
    'this attack automatically fails if the target does not have any magical abilities',
    () => ({
      kind: 'clause_annotation',
      tag: 'choose_target_note',
    }),
  ),
  pat('spell_attack_ignores_cover_miss', 'this attack ignores cover and all miss chances', () => ({
    kind: 'clause_annotation',
    tag: 'choose_target_note',
  })),
  pat('spell_attack_no_thin_walls', 'this attack does not damage thin walls in the area', () => ({
    kind: 'clause_annotation',
    tag: 'choose_target_note',
  })),
  pat(
    'spell_overhanging_cover_note',
    'creatures under overhanging structures may have cover from the attack or be entirely excluded from the effect based on their location',
    () => ({
      kind: 'clause_annotation',
      tag: 'choose_target_note',
    }),
  ),
  pat(
    'spell_double_non_metallic_objects',
    'both damage instances are doubled if the target is an object or static creature that is not metallic',
    () => ({
      kind: 'clause_annotation',
      tag: 'conditional_multiplier',
    }),
  ),
  pat(
    'spell_briefly_cant_use_again',
    "after you use this ability , you briefly can't use it again",
    () => ({
      kind: 'clause_annotation',
      tag: 'once_per_turn_per_target',
    }),
  ),
  pat(
    'spell_sustain_stop_benefit_count',
    'when you stop sustaining this spell , you gain a benefit based on how many times you sustained it',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_sustain',
    }),
  ),
  pat(
    'spell_sustain_lasts_while_sustained',
    'this effect normally lasts as long as you sustain it',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_sustain',
    }),
  ),
  pat(
    'spell_minor_activate_on_strike',
    'whenever you make a strike , you can activate this effect as a minor action',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_attack_roll',
    }),
  ),
  pat('spell_growing_chill_flavor', 'the target feels a growing chill', () => ({
    kind: 'clause_annotation',
    tag: 'choose_target_note',
  })),
  pat(
    'spell_armor_enhancement_bonus',
    'you gain a + {bonus:int} enhancement bonus to your armor defense',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_cast_or_sustain',
    }),
  ),
  pat(
    'spell_ranged_strike_defense_bonus',
    'you gain a + {bonus:int} bonus to your defenses against ranged strikes',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_cast_or_sustain',
    }),
  ),
  pat(
    'spell_increase_hp_loss_half_max',
    'you can increase this hit point loss to be equal to half your maximum hit points',
    () => ({
      kind: 'clause_annotation',
      tag: 'choose_target_note',
    }),
  ),
  pat(
    'spell_spend_one_stamina',
    'you can spend {amount:int} stamina',
    () => ({
      kind: 'clause_annotation',
      tag: 'choose_target_note',
    }),
    { priorityGroup: 'spend_stamina', priority: 0 },
  ),
  pat(
    'spell_if_you_do_acc_bonus',
    'if you do , you gain a + {bonus:int} accuracy bonus with the attack',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'conditional_accuracy_bonus',
      accuracyModifier: intCapture(m, 'bonus'),
    }),
  ),
];
