/**
 * Spell chronomancy (time lock, time stop, instant reversal, haste, rewind,
 * accelerated evasion/dodge/draw, temporal stasis, pour time sideways) and
 * ice-crystal cryomancy patterns (Layer 3, pure).
 * Combined into a single validated registry in `parser/clause_patterns.ts`.
 */

import type { PatternDef } from '@src/compiler/pattern_dsl';
import {
  defenseList,
  parseDiceToken,
  pat,
  signedModifier,
  strCapture,
  toAreaSizeCode,
  toRangeBandCode,
  toRiseDefense,
  type ParsedClauseItem,
  type SpellUnmodeledDomainKind,
} from '@src/compiler/parser/patterns/shared';

const DOMAIN_CLAUSES: ReadonlyArray<readonly [string, string, SpellUnmodeledDomainKind]> = [
  ['spell_disintegrate_dust', 'only a fine dust remains', 'modifier_rule'],
  [
    'spell_disintegrate_equip',
    "a disintegrated creature's equipment is unaffected",
    'modifier_rule',
  ],
  [
    'spell_cripple_flavor',
    'when you cast this spell , the flesh on your body visibly ripples and writhes',
    'non_combat_utility',
  ],
  [
    'spell_fleshspike_bleed_extra',
    'any extra damage also applies to this bleeding damage',
    'modifier_rule',
  ],
  [
    'spell_boon_holy_light',
    'when you cast this spell , a holy light emanates from you like a torch',
    'non_combat_utility',
  ],
  [
    'spell_boon_invuln_flavor',
    'illuminated objects seem more solid and secure',
    'non_combat_utility',
  ],
  [
    'spell_boon_annih_flavor',
    'the light casts sharp and dangerous-looking shadows',
    'non_combat_utility',
  ],
  [
    'spell_blessing_phys_str_wt',
    'in addition , if you choose strength , each target gains a + {amt:int} enhancement bonus to strength that only applies the purpose of determining its weight limits',
    'modifier_rule',
  ],
  [
    'spell_channel_flame_draw',
    'whenever you use a fire ability , you can draw power from {n:int} {size:areaSize} or larger mundane fire within {range:rangeBand} range',
    'resource_economy',
  ],
  [
    'spell_channel_flame_acc',
    'when you do , you gain a + {amt:int} accuracy bonus with that ability this turn',
    'modifier_rule',
  ],
  [
    'spell_channel_flame_scale',
    'for each size category above {base:areaSize} that you siphon in this way , this accuracy bonus increases by {inc:int} , to a maximum of a + {cap:int} bonus from a {capSize:areaSize} flame',
    'modifier_rule',
  ],
  [
    'spell_channel_flame_equiv',
    'as normal , {n:int} objects of 1 size category are equivalent to 1 object of a larger size category , so you could siphon {n2:int} {s1:areaSize} torch flames instead of a {s2:areaSize} campfire',
    'resource_economy',
  ],
  [
    'spell_channel_flame_true_size',
    'when you combine sources of fire in this way , they use their true size for determining whether they are extinguished',
    'non_combat_utility',
  ],
  [
    'spell_pyroclasm_self_target',
    'this typically means you include yourself as a target',
    'modifier_rule',
  ],
  [
    'spell_immolating_fireball_vital',
    'if a creature takes a vital wound from this damage that leaves it unconscious , its body is completely destroyed by flame',
    'modifier_rule',
  ],
  ['spell_immolating_fireball_ash', 'only a pile of ashes remains', 'non_combat_utility'],
  [
    'spell_immolating_fireball_equip',
    "an immolated creature's equipment is unaffected",
    'non_combat_utility',
  ],
  [
    'spell_flame_breath_action',
    'for the duration of this spell , you can breathe fire like a dragon as a standard action',
    'modifier_rule',
  ],
  [
    'spell_eyes_of_flame_action',
    'you can set creatures on fire simply by staring at them as a standard action',
    'modifier_rule',
  ],
  ['spell_phoenix_embody', 'you embody the soul of the undying phoenix', 'non_combat_utility'],
  [
    'spell_phoenix_die_ash',
    'if you die , your body and equipment catch fire and are instantly burned to ash',
    'modifier_rule',
  ],
  [
    'spell_phoenix_track_turn',
    'however , you continue tracking your turn in combat',
    'modifier_rule',
  ],
  [
    'spell_phoenix_resurrect',
    'at the start of your next turn , you are resurrected in the open space closest to where you died with all of your equipment intact',
    'resource_economy',
  ],
  [
    'spell_phoenix_no_penalty',
    'unlike normal , resurrecting in this way does not impose any penalties on you',
    'modifier_rule',
  ],
  [
    'spell_phoenix_return_state',
    'your return in the same state in which you died , with 3 exceptions : you return at full hit points , with all of your conditions removed',
    'resource_economy',
  ],
  [
    'spell_phoenix_vital_rolls',
    'all of your vital rolls for your vital rolls that were 0 or lower become 1 , preventing you from dying again immediately',
    'modifier_rule',
  ],
  [
    'spell_immolate_extra_both',
    'any extra damage applies to both the initial damage and the burn',
    'modifier_rule',
  ],
  [
    'spell_gift_of_knowledge_reroll',
    'in addition , once per hour you may reroll 1 knowledge check you make and take the higher result',
    'non_combat_utility',
  ],
  [
    'spell_reveal_vuln_cond',
    "as a condition , the target's vulnerabilities become clear for all to see",
    'illusion_or_social',
  ],
  [
    'spell_reveal_vuln_know',
    'anyone looking at it intuitively knows everything that it is vulnerable , resistant , and immune to',
    'illusion_or_social',
  ],
  [
    'spell_blinding_visions_flavor',
    'when you cast this spell , visions of possible futures visibly cloud around you',
    'non_combat_utility',
  ],
  [
    'spell_interposing_force_unable',
    'the target is briefly unable to move closer to you without effort',
    'movement_mode',
  ],
  [
    'spell_interposing_force_range',
    'this does not impede its movement unless its movement would bring it closer to you while it is within {range:rangeBand} range of you',
    'movement_mode',
  ],
  [
    'spell_interposing_force_dv',
    'as part of the movement , it can make a might check with a difficulty value of {dv:int}',
    'movement_mode',
  ],
  [
    'spell_interposing_force_cost',
    'if it succeeds , its movement towards you costs double the normal available movement',
    'movement_mode',
  ],
  [
    'spell_interposing_force_fail',
    'otherwise , it is unable to move towards you , and that part of its movement is wasted',
    'movement_mode',
  ],
  ['spell_interposing_force_dv_inc', 'the difficulty value increases to {dv:int}', 'modifier_rule'],
  [
    'spell_fling_object_choose',
    'choose a {s1:areaSize} or {s2:areaSize} unattended object within {range:rangeBand} range',
    'non_combat_utility',
  ],
  [
    'spell_fling_object_throw',
    'you fling that object at another creature or object within {range:rangeBand} range of you',
    'modifier_rule',
  ],
  [
    'spell_mind_shove_same_dir',
    'each target of this spell must be pushed in the same direction',
    'movement_mode',
  ],
  [
    'spell_mind_shove_diff_dir',
    'each target of this spell can be pushed in a different direction of your choice',
    'movement_mode',
  ],
  [
    'spell_animated_weapon_fly',
    'the weapon flies out of your hand to strike at range , granting this strike the long tag',
    'modifier_rule',
  ],
  [
    'spell_animated_weapon_return',
    'it flies back into your hand after making the strike',
    'modifier_rule',
  ],
  [
    'spell_mind_arrow_dmg',
    'as normal for a longbow , the strike deals damage equal to {dice:dice} + half your power , and your range limits with this strike are 90 / 270',
    'modifier_rule',
  ],
  [
    'spell_mind_arrow_dmg_compact',
    'as normal for a longbow , the strike deals damage equal to {dice:dice} + half your power , and your range limits with this strike are 90/270',
    'modifier_rule',
  ],
  [
    'spell_mind_arrow_quiver',
    'the arrow must be easily accessible on your person , such as in a quiver',
    'non_combat_utility',
  ],
  [
    'spell_mind_arrow_prof',
    'you do not have to be proficient with bows , and you do not have to manually draw the arrow',
    'modifier_rule',
  ],
  [
    'spell_floating_arm_nonheavy',
    'you can hold a non-heavy weapon or shield without using a free hand',
    'resource_economy',
  ],
  [
    'spell_floating_arm_any',
    'you can hold any weapon or shield without using a free hand',
    'resource_economy',
  ],
  [
    'spell_floating_arm_single',
    'it functions as if you were holding it in a single hand',
    'modifier_rule',
  ],
  [
    'spell_floating_arm_two',
    'it functions as if you were holding it in 2 hands if possible , or 1 hand otherwise',
    'modifier_rule',
  ],
  [
    'spell_floating_arm_penalties',
    'you still suffer the normal penalties if you are not proficient with it , or if it is not sized appropriately for you',
    'modifier_rule',
  ],
  [
    'spell_shared_kinetic_shield_choose',
    'choose up to {n:int} ally within {range:rangeBand} range',
    'damage_reduction',
  ],
  [
    'spell_repulsion_field_initial',
    'creatures in the area at the time that the spell is cast are unaffected by the spell',
    'movement_mode',
  ],
  [
    'spell_repulsion_field_block',
    "the target is unable to enter the spell's area for the rest of its turn",
    'movement_mode',
  ],
  ['spell_repulsion_field_cancel', 'the rest of its movement is cancelled', 'movement_mode'],
  ['spell_repulsion_field_brief', 'the effect lasts briefly on the target', 'modifier_rule'],
  [
    'spell_implosion_vital',
    'if the target takes a vital wound from either instance of damage that leaves it unconscious , it is crushed into a small sphere and immediately dies',
    'modifier_rule',
  ],
  [
    'spell_implosion_sphere',
    'the sphere left behind is {n:int} size categories smaller than the original creature',
    'non_combat_utility',
  ],
  ['spell_kinetic_impedance_range', 'it suffers no ill effects beyond that range', 'modifier_rule'],
  [
    'spell_boulder_heave_occ',
    'if the area above you is occupied , this spell fails without effect',
    'non_combat_utility',
  ],
  [
    'spell_boulder_heave_waste',
    'otherwise , the boulder disappears and this spell is wasted',
    'non_combat_utility',
  ],
  [
    'spell_meteor_los',
    'the bottom of the area must be grounded , and you must have line of sight and line of effect to both the top and bottom of the area',
    'modifier_rule',
  ],
  ['spell_meteor_appear', 'a meteor appears at the top of the area', 'non_combat_utility'],
  [
    'spell_meld_stone_enter',
    'you and up to {wt:int} pounds of nonliving equipment meld into {n:int} stone object you touch that is at least as large as your body',
    'movement_mode',
  ],
  [
    'spell_meld_stone_excess',
    'if you try to bring excess equipment into the stone , the spell fails without effect',
    'non_combat_utility',
  ],
  [
    'spell_meld_stone_move',
    'as long as the spell lasts , you can move within the stone as if it was thick water',
    'movement_mode',
  ],
  [
    'spell_meld_stone_part',
    'however , at least part of you must remain within {dist:int} foot of the place you originally melded with the stone',
    'movement_mode',
  ],
  [
    'spell_meld_stone_breathe',
    'you gain no special ability to breathe or see while embedded the stone , and you cannot speak if your mouth is within the stone',
    'non_combat_utility',
  ],
  [
    'spell_meld_stone_sound',
    'the stone muffles sound , but very loud noises may reach your ears within it',
    'non_combat_utility',
  ],
  [
    'spell_meld_stone_exit',
    'if you fully exit the stone , this ability is dismissed',
    'modifier_rule',
  ],
  [
    'spell_meld_stone_expel',
    'if this spell ends before you exit the stone , or if the stone stops being a valid target for the spell ( such as if it is broken into pieces ) , you are forcibly expelled from the stone',
    'movement_mode',
  ],
  [
    'spell_meld_stone_expel_dmg',
    'when you are forcibly expelled from the stone , you take {dice:dice} bludgeoning damage and become dazed as a condition',
    'modifier_rule',
  ],
  [
    'spell_swallowed_earth_los',
    'while it is swallowed by the earth , it does not have line of sight or line of effect to any creature other than itself',
    'movement_mode',
  ],
  [
    'spell_swallowed_earth_escape',
    'the target can remove this condition by making a difficulty value {dv:int} might check as a standard action',
    'movement_mode',
  ],
  [
    'spell_swallowed_earth_destroy',
    'if the earth or stone it is swallowed by is destroyed or otherwise rendered unable to contain the creature , this ability is dismissed',
    'modifier_rule',
  ],
  [
    'spell_swallowed_earth_reappear',
    'when this effect ends , the target reappears in the closest unoccupied space to where it was swallowed by the earth',
    'movement_mode',
  ],
  [
    'spell_swallowed_earth_teleport',
    'some effects such as teleportation can also remove the target from the fissure , which also ends the condition',
    'movement_mode',
  ],
  [
    'spell_earthen_fort_create',
    'you construct a fortification made of packed earth within {range:rangeBand} range',
    'non_combat_utility',
  ],
  [
    'spell_earthen_fort_squares',
    'this takes the form of up to {n:int} contiguous 5 - foot squares , each of which is {t:int} inches thick',
    'non_combat_utility',
  ],
  [
    'spell_earthen_fort_angle',
    'the squares can be placed at any angle and used to form any structure as long as that structure is stable',
    'non_combat_utility',
  ],
  [
    'spell_earthen_fort_height',
    'since the fortifications are made of packed earth , their maximum weight is limited , and structures taller than {h:int} feet high are usually impossible',
    'non_combat_utility',
  ],
  [
    'spell_earthen_fort_stats',
    'a typical {size:areaSize} wall made of earth has {hp:int} hit points , {hard:int} hardness , and a sunder dv of {dv:int}',
    'non_combat_utility',
  ],
  [
    'spell_earthen_fort_slow',
    'the fortifications form slowly , rather than instantly',
    'non_combat_utility',
  ],
  [
    'spell_earthen_fort_complete',
    'the structure becomes complete at the end of your next turn',
    'non_combat_utility',
  ],
  [
    'spell_earthen_fort_trap',
    'this makes it difficult to trap creatures within structures formed',
    'non_combat_utility',
  ],
  [
    'spell_solid_earthglide_stone',
    'unlike most burrow speeds , this burrow speed also allows you to pass through solid stone',
    'movement_mode',
  ],
  [
    'spell_personal_grav_adjust',
    'once during your turn , while you are within {dist:int} feet of an unattended object at least {n:int} size category larger than you , you can adjust your personal gravity as a free action',
    'movement_mode',
  ],
  [
    'spell_personal_grav_pull',
    'when you do , gravity pulls you towards that object instead of in the normal direction',
    'movement_mode',
  ],
  [
    'spell_personal_grav_walls',
    'this allows you to walk normally on walls or even ceilings',
    'movement_mode',
  ],
  [
    'spell_personal_grav_poise',
    'whenever you change the direction that gravity pulls you , you must make a difficulty value {dv:int} poise check to keep your feet',
    'movement_mode',
  ],
  [
    'spell_personal_grav_fail',
    'failure means you fall prone and your movement ends',
    'movement_mode',
  ],
  [
    'spell_earthcraft_create',
    'this spell creates up to {n:int} weapons , suits of body armor , or shields from a {size:areaSize} or smaller unattended body of earth or stone within {dist:int} feet of you',
    'non_combat_utility',
  ],
  [
    'spell_earthcraft_size',
    'the body targeted must be at least as large as the largest item you create',
    'non_combat_utility',
  ],
  [
    'spell_earthcraft_max',
    'it is sized appropriately for the target , up to a maximum of a {size:areaSize} size item',
    'non_combat_utility',
  ],
  [
    'spell_earthcraft_appear',
    'the items appear in your hand or on the ground at your feet',
    'non_combat_utility',
  ],
  [
    'spell_suppress_item_mental',
    "if the object is attended by a creature , the attack must also beat the attending creature's mental defense",
    'dispel_suppress',
  ],
  [
    'spell_suppress_magic_targets',
    'this can only target magical effects that are sustained or which have a specific duration',
    'dispel_suppress',
  ],
  [
    'spell_suppress_magic_includes',
    'this includes brief effects , conditions , and sustain abilities , but it does not include attuned effects or permanent magical abilities on creatures',
    'dispel_suppress',
  ],
  ['spell_suppress_magic_no_explode', 'the attack cannot explode by any means', 'dispel_suppress'],
  [
    'spell_suppress_magic_defense',
    "the target's defense against this attack is equal to {base:int} + twice its rank",
    'dispel_suppress',
  ],
  [
    'spell_suppress_magic_no_interrupt',
    'this spell cannot be used to interrupt or negate immediate effects , such as spells being cast',
    'dispel_suppress',
  ],
  [
    'spell_suppress_magic_sustain',
    'the effect is suppressed as long as you sustain this ability',
    'dispel_suppress',
  ],
  [
    'spell_my_shadow_hungers_miasma',
    'you create a field of dark miasma in a {size:areaSize} radius zone from you',
    'non_combat_utility',
  ],
];

/** Spell chronomancy and ice-crystal resource pattern definitions. */
export const SPELL_CHRONOMANCY_RESOURCE_PATTERNS: readonly PatternDef<ParsedClauseItem>[] = [
  pat(
    'spell_suppress_magic_attack',
    'make an attack against a random magical effect active in that square , if any exist',
    () => ({
      kind: 'dispel_spec',
      dispelMode: 'suppress',
      affectsTargetScope: 'random_active_magic',
    }),
  ),
  ...DOMAIN_CLAUSES.map(([id, tpl, domain]) =>
    pat(id, tpl, () => ({ kind: 'unmodeled_domain', domain })),
  ),
  pat(
    'spell_mighty_blastwave_fling',
    'if the target is {size:areaSize} or smaller , you fling it {dist:int} feet away from you',
    () => ({ kind: 'unmodeled_domain', domain: 'movement_mode' }),
    { priorityGroup: 'spell_fling_geometry', priority: 20 },
  ),
  // --- Time Lock (`time lock -- mind / location / health`) ---
  pat(
    'spell_time_lock_create_single',
    "you create a time lock for the target's current {lockKind:conditions|location}",
    () => ({
      kind: 'unmodeled_domain',
      domain: 'resource_economy',
    }),
  ),
  pat(
    'spell_time_lock_create_hp',
    "you create a time lock for the target's current hit points",
    () => ({
      kind: 'unmodeled_domain',
      domain: 'resource_economy',
    }),
  ),
  pat(
    'spell_time_lock_unseal_conditions',
    "unsealing the time lock causes the creature's conditions to become identical to the locked conditions",
    () => ({
      kind: 'unmodeled_domain',
      domain: 'resource_economy',
    }),
  ),
  pat(
    'spell_time_lock_unseal_hp',
    "unsealing the time lock causes the creature's hit points to become identical to the locked hit points",
    () => ({
      kind: 'unmodeled_domain',
      domain: 'resource_economy',
    }),
  ),
  pat(
    'spell_time_lock_unseal_location',
    'unsealing the time lock causes the creature to disappear from its current location and reappear in the locked location',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_time_lock_excess_conditions',
    'this removes any excess conditions and reapplies any missing conditions',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'resource_economy',
    }),
  ),
  pat(
    'spell_time_lock_occupied_space',
    'if the locked location is occupied , the creature reappears in the closest open space',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_time_lock_ends_on_unseal',
    'when the time lock is unsealed , this effect ends',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_sustain',
      dismissOnUse: true,
    }),
  ),
  pat(
    'spell_time_lock_reduce_stamina',
    'in addition , the creature reduces its stamina by {count:int}',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'resource_economy',
    }),
  ),

  // --- Time Stop ---
  pat(
    'spell_time_stop_extra_turns',
    'you can take {count:int} turns of actions immediately',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'modifier_rule',
    }),
  ),
  pat(
    'spell_time_stop_others_fixed',
    'during this time , all other creatures and objects are fixed in time , and cannot be targeted , moved , damaged , or otherwise affected by outside forces in any way',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'modifier_rule',
    }),
  ),
  pat(
    'spell_time_stop_self_areas',
    'you can still affect yourself and create areas or new effects',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'modifier_rule',
    }),
  ),
  pat(
    'spell_time_stop_vulnerable_danger',
    'you are still vulnerable to danger , such as from heat or dangerous gases',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'modifier_rule',
    }),
  ),
  pat(
    'spell_time_stop_undetectable',
    'however , you cannot be detected by any means while you travel',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'illusion_or_social',
    }),
  ),
  pat(
    'spell_time_stop_short_rest_cooldown',
    'after you cast this spell , you cannot cast it again until you finish a short rest',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_cast_or_sustain',
      dismissOnUse: true,
    }),
  ),

  // --- Instant Reversal -- Decision ---
  pat(
    'spell_instant_reversal_decision_trigger',
    'whenever you make an attack during your action and learn whether you hit or missed , you can use this ability to rewind time to the start of your action',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_attack_roll',
      dismissOnUse: true,
    }),
  ),
  pat(
    'spell_instant_reversal_decision_before_damage',
    'you must use this ability before determining any damage dealt or any other effects of the attack',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_attack_roll',
    }),
  ),
  pat(
    'spell_instant_reversal_decision_undone',
    "all effects of your action are undone , except that you don't recover any stamina you lost during your original action",
    () => ({
      kind: 'unmodeled_domain',
      domain: 'resource_economy',
    }),
  ),
  pat(
    'spell_instant_reversal_decision_different_ability',
    'you can use {art:a|an} different ability on your new action , or simply make a new attack roll with the same ability and hope it succeeds this time',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'modifier_rule',
    }),
  ),

  // --- Temporal Stasis, Pour Time Sideways, Hostile Timeseal ---
  pat('spell_stasis_self_brief', 'you are briefly locked in stasis', () => ({
    kind: 'unmodeled_domain',
    domain: 'modifier_rule',
  })),
  pat('spell_stasis_target', 'the target is locked in stasis', () => ({
    kind: 'unmodeled_domain',
    domain: 'modifier_rule',
  })),
  pat(
    'spell_stasis_target_eot_brief',
    'at the end of your turn , the target is briefly locked in stasis',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'end_of_turn',
    }),
  ),
  pat(
    'spell_timeseal_frozen_if_injured',
    'if the target is injured , it becomes briefly frozen in time',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'modifier_rule',
    }),
  ),
  pat(
    'spell_pour_time_after_minor_speed',
    'during your next turn after the stasis ends , you can take an extra minor action during your turn , and you add your speed to your available movement',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_pour_time_after_no_move',
    'during your next turn after the stasis ends , you cannot take any move actions , and your available movement is {amount:int}',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_pour_time_extra_standard',
    'however , you can take an extra standard action that turn',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'modifier_rule',
    }),
  ),
  pat(
    'spell_temporal_stasis_target',
    'choose either yourself or {count:int} {size:areaSize} or smaller ally or unattended object within {range:rangeBand} range',
    () => ({
      kind: 'ally_boon_target',
      targetScope: 'self_and_allies',
    }),
  ),
  pat(
    'spell_temporal_stasis_self_duration',
    'if you use this ability on yourself , it instead lasts for a number of turns you choose when you cast the spell , up to a maximum of {maxTurns:int} turns',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'modifier_rule',
    }),
  ),
  pat(
    'spell_stasis_immune_after_it_return',
    'after it returns to normal , it becomes immune to this effect until it finishes a short rest',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'modifier_rule',
    }),
  ),
  pat(
    'spell_stasis_immune_after_target_return',
    'after the target returns to normal , it becomes immune to this effect until it finishes a short rest',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'modifier_rule',
    }),
  ),
  pat(
    'spell_timeseal_immune_all',
    'it becomes completely immune to all damage , attacks , and effects of any kind',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'damage_reduction',
    }),
  ),
  pat(
    'spell_timeseal_cannot_act',
    'in addition , it cannot act in any way , and the duration of other effects on it does not expire',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'modifier_rule',
    }),
  ),
  pat(
    'spell_timeseal_return_next_turn',
    'at the end of your next turn , it returns to normal , with no awareness of the intervening time',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'end_of_turn',
      dismissOnUse: true,
    }),
  ),

  // --- Haste & Rewind Damage ---
  pat(
    'spell_greater_haste_extra_minor',
    'you can also take an additional minor action each turn',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'modifier_rule',
    }),
  ),
  pat(
    'spell_weapon_haste_no_extra_damage',
    'any extra damage does not apply to this strike',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'modifier_rule',
    }),
  ),
  pat(
    'spell_weapon_haste_brief_cooldown',
    "after you use this ability , you briefly can't do so again",
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_sustain',
      dismissOnUse: true,
    }),
  ),
  pat(
    'spell_rewind_damage_consecutive_double',
    'this recovery is doubled for each consecutive turn that you have cast this spell on the same target',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'modifier_rule',
    }),
  ),

  // --- Accelerated Evasion / Dodge / Draw ---
  pat(
    'spell_accelerated_dodge_add_speed',
    'in addition , you add {mult:half|twice} your speed to your available movement',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_accelerated_evasion_pair_def',
    'you take no damage when an area ability attacks and misses your {def1:defense} or {def2:defense} defense',
    () => ({
      kind: 'damage_reduction_spec',
      evasionNoMissDamage: 'armor_or_reflex',
    }),
  ),
  pat(
    'spell_accelerated_evasion_any_def',
    'you take no damage when an area ability attacks and misses any of your defenses',
    () => ({
      kind: 'damage_reduction_spec',
      evasionNoMissDamage: 'any_defense',
    }),
  ),
  pat(
    'spell_accelerated_evasion_limits',
    'this does not protect you from any non-damaging effects of those abilities , or from abilities that affect multiple specific targets without affecting an area',
    () => ({
      kind: 'clause_annotation',
      tag: 'choose_target_note',
    }),
  ),
  pat(
    'spell_accelerated_draw_weapons',
    'you draw {low:int} or {high:int} weapons into your free hands',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'resource_economy',
    }),
  ),

  // --- Ice Crystal gain / spend / scaling & Cryomancy attacks ---
  pat(
    'spell_ice_crystal_gain_heat_sources',
    'if the area includes at least {count:int} spaces occupied by living creatures or other heat sources , you gain {art:a|an} ice crystal',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_cast_or_sustain',
      iceCrystalDelta: 1,
    }),
  ),
  pat(
    'spell_ice_crystal_gain_growing_chill',
    'you gain {art:a|an} ice crystal , and the target feels a growing chill',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_cast_or_sustain',
      iceCrystalDelta: 1,
    }),
    { priorityGroup: 'spell_ice_crystal_gain', priority: 20 },
  ),
  pat(
    'spell_cryo_delayed_damage_next_turn',
    'at the end of its next turn , it takes {dice:dice} damage plus {extra:dice} per {perPower:int} power [hasDouble: , and any extra damage is doubled]',
    (m) => ({
      kind: 'target_damage_clause',
      formula: {
        dice: parseDiceToken(strCapture(m, 'dice')),
        powerPerDie: {
          die: parseDiceToken(strCapture(m, 'extra')),
          powerPer: Number.parseInt(strCapture(m, 'perPower'), 10),
        },
        ...(m.flags.hasDouble ? { doubleExtraDamage: true } : {}),
      },
    }),
    { priorityGroup: 'delayed_damage_next_turn', priority: 14 },
  ),
  pat(
    'spell_attack_vs_enemies_width_line',
    'make an attack vs . {def1:defense} against all enemies in a {size:areaSize} , {widthFt:int} ft . wide line from you',
    (m) => ({
      kind: 'attack_area',
      defenses: defenseList(m),
      shape: 'line',
      size: toAreaSizeCode(strCapture(m, 'size')),
      widthFt: Number.parseInt(strCapture(m, 'widthFt'), 10),
      selector: 'enemies',
      from: 'you',
    }),
    { priorityGroup: 'attack_vs', priority: 12 },
  ),
  pat(
    'spell_ice_crystal_gain_if_slowed_size',
    'if any {size:areaSize} or larger creatures are slowed by this spell , you gain {art:a|an} ice crystal',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_cast_or_sustain',
      iceCrystalDelta: 1,
    }),
  ),
  pat(
    'spell_frost_breath_setup',
    'for the duration of this spell , you can breathe cold like a dragon as a standard action',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_cast_or_sustain',
    }),
  ),
  pat(
    'spell_when_do_attack_vs_area',
    'when you do , make an attack vs . {def1:defense} against everything in a {size:areaSize} {shape:areaShape} from you',
    (m) => ({
      kind: 'attack_area',
      defenses: defenseList(m),
      shape: strCapture(m, 'shape') as 'burst' | 'cone' | 'line' | 'radius',
      size: toAreaSizeCode(strCapture(m, 'size')),
      selector: 'everything',
      from: 'you',
    }),
    { priorityGroup: 'attack_vs', priority: 12 },
  ),
  pat(
    'spell_ice_crystal_gain_if_damage_size',
    'when you use this ability , if any {size:areaSize} or larger creatures take damage from it , you gain {art:a|an} ice crystal',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_cast_or_sustain',
      iceCrystalDelta: 1,
    }),
  ),
  pat(
    'spell_bonechill_flavor_setup',
    'when you cast this spell , ice forms on your body and the air chills around you',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_cast_or_sustain',
    }),
  ),
  pat(
    'spell_next_turn_attack_vs_range',
    'during your next turn , you can spend a standard action to make an attack vs . {def1:defense} against something within {range:rangeBand} range',
    (m) => ({
      kind: 'attack_single',
      defenses: [toRiseDefense(strCapture(m, 'def1'))],
      range: toRangeBandCode(strCapture(m, 'range')),
    }),
    { priorityGroup: 'attack_vs', priority: 12 },
  ),
  pat(
    'spell_crystalline_power_spend',
    'whenever you cast a non-attunable spell , you can spend {art:a|an} ice crystal to activate this effect as a minor action',
    () => ({
      kind: 'sustain_trigger_spec',
      phase: 'on_sustain',
      iceCrystalDelta: -1,
    }),
  ),
  pat(
    'spell_crystalline_power_bonus',
    'if you do , the spell gains a {accSign:sign} {accAmount:int} accuracy bonus and deals {dice:dice} extra damage this turn',
    (m) => ({
      kind: 'clause_annotation',
      tag: 'conditional_accuracy_bonus',
      accuracyModifier: signedModifier(m, 'accSign', 'accAmount'),
    }),
  ),
];
