/**
 * Spell movement mode, push/fling/pull/clockwise geometry, teleportation,
 * natural weapon, and polymorph form-shift patterns (Layer 3, pure).
 * Combined into a single validated registry in `parser/clause_patterns.ts`.
 */

import type { PatternDef } from '@src/compiler/pattern_dsl';
import {
  defenseList,
  intCapture,
  pat,
  strCapture,
  toAreaSizeCode,
  toRangeBandCode,
  type ParsedClauseItem,
} from '@src/compiler/parser/patterns/shared';

/** Spell movement, push/fling/pull, teleport, natural weapon, and polymorph pattern definitions. */
export const SPELL_MOVEMENT_POLYMORPH_PATTERNS: readonly PatternDef<ParsedClauseItem>[] = [
  // --- Natural weapons & polymorph form-shift grants ---
  pat(
    'spell_natural_weapon_choice',
    'you gain either {biteCount:int} bite natural weapon or {clawCount:int} claws',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'natural_weapon_form',
    }),
    { priorityGroup: 'spell_natural_weapon', priority: 10 },
  ),
  pat(
    'spell_natural_weapon_tentacles',
    'you gain {count:int} aqueous natural weapons that resemble tentacles extending from your torso',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'natural_weapon_form',
    }),
    { priorityGroup: 'spell_natural_weapon', priority: 10 },
  ),
  pat(
    'spell_natural_weapon_stats_it',
    'it functions as a natural weapon deals {dice:dice} damage and has the water and long weapon tags',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'natural_weapon_form',
    }),
    { priorityGroup: 'spell_natural_weapon', priority: 10 },
  ),
  pat(
    'spell_natural_weapon_stats_each',
    'each natural weapon deals {dice:dice} damage and has the water , long , and light tags',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'natural_weapon_form',
    }),
    { priorityGroup: 'spell_natural_weapon', priority: 10 },
  ),
  pat('spell_natural_weapon_see_ref', 'for details , see natural weapons', () => ({
    kind: 'unmodeled_domain',
    domain: 'natural_weapon_form',
  })),
  pat(
    'spell_polymorph_clumsy_new_size',
    'this spell makes you slightly clumsy in your new size',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'natural_weapon_form',
    }),
  ),
  pat('spell_polymorph_increases_base_speed', 'it also increases your base speed', () => ({
    kind: 'unmodeled_domain',
    domain: 'movement_mode',
  })),
  pat(
    'spell_polymorph_speed_penalty_all_modes',
    'you take a - {feet:int} foot penalty to your speed with all of your movement modes',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),

  // --- Movement modes: fly, swim, glide, burrow, climb, hover, unsteady ---
  pat(
    'spell_movement_gain_fly_speed',
    'you gain {article:a|an} {tier:slow|average|fast} fly speed [hasLimit: with a maximum height of {feet:int} feet]',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
    { priorityGroup: 'spell_gain_movement_mode', priority: 10 },
  ),
  pat(
    'spell_movement_gain_swim_or_glide',
    '[inAdd: in addition ,] you gain {article:a|an} {tier:slow|average|fast} {mode:swim|glide|burrow|climb} speed',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
    { priorityGroup: 'spell_gain_movement_mode', priority: 10 },
  ),
  pat(
    'spell_movement_upgrade_swim_speed',
    'if you already have a slow swim speed , your swim speed becomes average instead',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_movement_swim_on_land',
    'if you have a swim speed , you can use it to move around on land',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_movement_submerged_unsteady',
    'you are always submerged in water , so you are unsteady if you do not have a swim speed',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_movement_target_unsteady_no_swim',
    'if it does not have a swim speed , it is unsteady',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_movement_no_unsteady_fly_1',
    'flying with this fly speed does not make you unsteady',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_movement_no_unsteady_fly_2',
    'since you have no walk speed , flying in this way does not make you unsteady',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_movement_replace_with_fly',
    'all of your normal movement modes are replaced with a {tier:slow|average|fast} fly speed with a {feet:int} foot height limit',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat('spell_movement_no_fly_speed', 'the target does not gain a fly speed', () => ({
    kind: 'unmodeled_domain',
    domain: 'movement_mode',
  })),
  pat(
    'spell_movement_cannot_breathe_fly_glide',
    'it cannot breathe air , fly , or glide , but it can use its other movement modes normally',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_movement_slowed_no_fly_glide',
    'the target is briefly slowed and unable to fly or glide',
    () => ({
      kind: 'target_effect',
      effect: 'slowed',
      duration: 'brief',
    }),
    { priorityGroup: 'brief_effect_target', priority: 15 },
  ),
  pat('spell_movement_move_through_creatures', 'you can move through creatures freely', () => ({
    kind: 'unmodeled_domain',
    domain: 'movement_mode',
  })),
  pat(
    'spell_movement_no_move_through_objects',
    'this does not allow you to move through inanimate objects',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_movement_jump_distance_bonus',
    'in addition , you gain a + {feet:int} foot enhancement bonus to your maximum horizontal jump distance',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_movement_vertical_jump_note',
    'this increases your maximum vertical jump distance normally',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_movement_upwards_double_cost',
    'moving it upwards costs twice the normal movement cost',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_movement_skyseal_borne_aloft',
    'the target is briefly borne aloft by heavy winds',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_movement_skyseal_hover_midair',
    'you fling it {feet:int} feet upwards , where it hovers in midair , which normally makes it unsteady',
    (m) => ({
      kind: 'spatial_rider',
      rider: { kind: 'fling_feet', feet: intCapture(m, 'feet'), trigger: 'hit' },
    }),
    { priorityGroup: 'spell_fling_geometry', priority: 15 },
  ),
  pat(
    'spell_movement_skyseal_intuitive_fly',
    'although it cannot use a walk speed or most other normal movement modes while midair , it gains an average fly speed with a {feet:int} foot height limit that it intuitively knows how to use',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_movement_skyseal_min_height',
    'although it can move around in the air with this fly speed , it cannot get lower than {feet:int} feet above the ground',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_movement_leave_midair',
    'you can leave the target midair after the fling , which usually makes it unsteady',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_movement_falls_end_of_turn',
    'it normally falls at the end of its turn [hasFallDmg: , potentially causing it to take falling damage]',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),

  // --- Push / fling / pull / clockwise geometry ---
  pat(
    'spell_push_fling_increase_distance',
    'whenever you push or fling a creature or object , you can increase the distance of that push or fling by up to {feet:int} feet',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_push_clockwise',
    '[inAdd: in addition ,] the target is pushed {feet:int} feet clockwise around you',
    (m) => ({
      kind: 'spatial_rider',
      rider: { kind: 'push_or_pull_feet', direction: 'clockwise', feet: intCapture(m, 'feet') },
    }),
    { priorityGroup: 'spell_push_geometry', priority: 20 },
  ),
  pat(
    'spell_push_clockwise_final_pos',
    'its final position should be the same distance from you as its starting position',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_push_direction_wind_or_water_target',
    '[inAdd: in addition ,] [hasSize: if the target is large or smaller ,] the target is pushed {feet:int} feet in the direction the {medium:wind|water} {verb:blows|flows}',
    (m) => ({
      kind: 'spatial_rider',
      rider: { kind: 'push_or_pull_feet', direction: 'away', feet: intCapture(m, 'feet') },
    }),
    { priorityGroup: 'spell_push_geometry', priority: 15 },
  ),
  pat(
    'spell_push_direction_wind_or_water_it',
    '[inAdd: in addition ,] [hasSize: if the target is large or smaller ,] it is pushed {feet:int} feet in the direction the {medium:wind|water} {verb:blows|flows}',
    (m) => ({
      kind: 'spatial_rider',
      rider: { kind: 'push_or_pull_feet', direction: 'away', feet: intCapture(m, 'feet') },
    }),
    { priorityGroup: 'spell_push_geometry', priority: 15 },
  ),
  pat(
    'spell_push_distance_increases',
    'the push distance increases to {feet:int} feet',
    (m) => ({
      kind: 'spatial_rider',
      rider: { kind: 'push_or_pull_feet', direction: 'away', feet: intCapture(m, 'feet') },
    }),
    { priorityGroup: 'spell_push_geometry', priority: 10 },
  ),
  pat(
    'spell_push_leaves_area_stops_it',
    'once it leaves the area , it stops being {verb:pushed|moved} and blocks any other targets from being pushed',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_push_leaves_area_stops_target',
    'once the target leaves the area , it stops being {verb:pushed|moved} and blocks any other targets from being pushed',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_push_if_damage_beats_brawn',
    'if the target takes damage and your attack result beats its brawn defense , you can push it up to {feet:int} feet',
    (m) => ({
      kind: 'spatial_rider',
      rider: { kind: 'push_or_pull_feet', direction: 'away', feet: intCapture(m, 'feet') },
      defense: 'brawn',
    }),
    { priorityGroup: 'spell_push_geometry', priority: 15 },
  ),
  pat(
    'spell_fling_upwards_also',
    'you also fling the target {feet:int} feet upwards',
    (m) => ({
      kind: 'spatial_rider',
      rider: { kind: 'fling_feet', feet: intCapture(m, 'feet'), trigger: 'hit' },
    }),
    { priorityGroup: 'spell_fling_geometry', priority: 15 },
  ),
  pat(
    'spell_fling_upwards_plain',
    'you fling the target {feet:int} feet upwards',
    (m) => ({
      kind: 'spatial_rider',
      rider: { kind: 'fling_feet', feet: intCapture(m, 'feet'), trigger: 'hit' },
    }),
    { priorityGroup: 'spell_fling_geometry', priority: 15 },
  ),
  pat(
    'spell_fling_away_from_you_it',
    '[hasSize: if the target is large or smaller ,] you fling it {feet:int} feet away from you',
    (m) => ({
      kind: 'spatial_rider',
      rider: { kind: 'push_or_pull_feet', direction: 'away', feet: intCapture(m, 'feet') },
    }),
    { priorityGroup: 'spell_fling_geometry', priority: 15 },
  ),
  pat(
    'spell_fling_away_from_you_target',
    '[hasSize: if the target is large or smaller ,] you fling the target {feet:int} feet away from you',
    (m) => ({
      kind: 'spatial_rider',
      rider: { kind: 'push_or_pull_feet', direction: 'away', feet: intCapture(m, 'feet') },
    }),
    { priorityGroup: 'spell_fling_geometry', priority: 15 },
  ),
  pat(
    'spell_fling_injured_up_or_horiz',
    'if the target is injured , you fling it up to {feet:int} feet upwards or horizontally',
    (m) => ({
      kind: 'spatial_rider',
      rider: { kind: 'fling_feet', feet: intCapture(m, 'feet'), trigger: 'hit' },
    }),
    { priorityGroup: 'spell_fling_geometry', priority: 15 },
  ),
  pat(
    'spell_fling_vert_or_horiz',
    'you fling the target up to {feet:int} feet vertically or horizontally',
    (m) => ({
      kind: 'spatial_rider',
      rider: { kind: 'fling_feet', feet: intCapture(m, 'feet'), trigger: 'hit' },
    }),
    { priorityGroup: 'spell_fling_geometry', priority: 10 },
  ),
  pat(
    'spell_fling_vert_and_random_horiz',
    'you fling the target {vfeet:int} feet vertically and {hfeet:int} feet in a random horizontal direction',
    (m) => ({
      kind: 'spatial_rider',
      rider: { kind: 'fling_feet', feet: intCapture(m, 'vfeet'), trigger: 'hit' },
    }),
    { priorityGroup: 'spell_fling_geometry', priority: 15 },
  ),
  pat(
    'spell_fling_vert_increases',
    'the vertical fling distance increases to {feet:int} feet',
    (m) => ({
      kind: 'spatial_rider',
      rider: { kind: 'fling_feet', feet: intCapture(m, 'feet'), trigger: 'hit' },
    }),
  ),
  pat(
    'spell_fling_object_towards_you',
    'as long as the object is not held in 2 hands or well secured , you fling the object up to {feet:int} feet towards you',
    (m) => ({
      kind: 'spatial_rider',
      rider: {
        kind: 'push_or_pull_feet',
        direction: 'toward',
        feet: intCapture(m, 'feet'),
      },
    }),
    { priorityGroup: 'spell_fling_geometry', priority: 15 },
  ),
  pat(
    'spell_fling_object_even_held',
    'you fling the object even if it is held in 2 hands or well secured',
    () => ({
      kind: 'spatial_rider',
      rider: {
        kind: 'push_or_pull_feet',
        direction: 'toward',
        feet: 60,
      },
    }),
    { priorityGroup: 'spell_fling_geometry', priority: 15 },
  ),
  pat(
    'spell_wind_tunnel_zone',
    'you create a continuous blast of wind in a {size:areaSize} , {width:int} ft . wide line-shaped zone from you',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'zone',
    }),
  ),
  pat('spell_wind_tunnel_direction', 'the wind blows either towards you or away from you', () => ({
    kind: 'unmodeled_domain',
    domain: 'movement_mode',
  })),
  pat('spell_wind_tunnel_choose_dir', 'you choose the direction when you cast the spell', () => ({
    kind: 'unmodeled_domain',
    domain: 'movement_mode',
  })),
  pat(
    'spell_skyseal_attack',
    'make an attack vs . {def1:defense} against all {size:areaSize} or smaller grounded enemies in a {areaSize:areaSize} radius from you',
    (m) => ({
      kind: 'attack_area',
      defenses: defenseList(m),
      shape: 'radius',
      size: toAreaSizeCode(strCapture(m, 'areaSize')),
      selector: 'enemies',
      from: 'you',
      groundedSameSurface: true,
    }),
    { priorityGroup: 'attack_vs', priority: 16 },
  ),
  pat(
    'spell_buffet_attack',
    'make an attack vs . {def1:defense} against up to {count:int} creatures within {range:rangeBand} range that each have a weight category of {weight:areaSize} or lighter',
    (m) => ({
      kind: 'attack_single',
      defenses: defenseList(m),
      range: toRangeBandCode(strCapture(m, 'range')),
    }),
    { priorityGroup: 'attack_vs', priority: 16 },
  ),
  pat(
    'spell_buffet_same_direction',
    'each target of this spell must be knocked back in the same direction',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_windtheft_attack',
    'make an attack vs . {def1:defense} against 1 object within {range:rangeBand} range',
    (m) => ({
      kind: 'attack_single',
      defenses: defenseList(m),
      range: toRangeBandCode(strCapture(m, 'range')),
    }),
    { priorityGroup: 'attack_vs', priority: 16 },
  ),
  pat(
    'spell_windtheft_object_weight',
    'the object must have a weight category of {size:areaSize} or less',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_windtheft_attended_object',
    "if the object is attended by a creature , the attack must also beat the attending creature's brawn and reflex defenses",
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_windtheft_catch_object',
    'you can use a free hand to catch the object if it reaches you',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),

  // --- Teleportation ---
  pat(
    'spell_teleport_to_surface',
    'you teleport into an unoccupied destination on a stable surface within {range:rangeBand} range',
    () => ({
      kind: 'spatial_rider',
      rider: { kind: 'teleport_feet', feet: 0 },
    }),
    { priorityGroup: 'spell_teleport', priority: 15 },
  ),
  pat(
    'spell_teleport_target_feet',
    '[hasSize: if the target is {size:areaSize} or smaller ,] you teleport it up to {feet:int} feet',
    (m) => ({
      kind: 'spatial_rider',
      rider: { kind: 'teleport_feet', feet: intCapture(m, 'feet') },
    }),
    { priorityGroup: 'spell_teleport', priority: 15 },
  ),
  pat(
    'spell_teleport_target_feet_injured',
    'if the target is {size:areaSize} or smaller and is injured , you teleport it up to {feet:int} feet',
    (m) => ({
      kind: 'spatial_rider',
      rider: { kind: 'teleport_feet', feet: intCapture(m, 'feet') },
    }),
    { priorityGroup: 'spell_teleport', priority: 20 },
  ),
  pat(
    'spell_teleport_target_feet_may',
    '[hasSize: if the target is {size:areaSize} or smaller ,] you may teleport it up to {feet:int} feet',
    (m) => ({
      kind: 'spatial_rider',
      rider: { kind: 'teleport_feet', feet: intCapture(m, 'feet') },
    }),
    { priorityGroup: 'spell_teleport', priority: 15 },
  ),
  pat(
    'spell_teleport_before_melee_touch',
    'once per turn , when you would make a melee strike or use an ability that requires touch on a creature other than yourself , you can first teleport up to {feet:int} feet',
    (m) => ({
      kind: 'spatial_rider',
      rider: { kind: 'teleport_feet', feet: intCapture(m, 'feet') },
    }),
    { priorityGroup: 'spell_teleport', priority: 15 },
  ),
  pat(
    'spell_teleport_item_to_hand',
    'as a minor action , you can teleport an item carried on your body into your free hand',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_teleport_item_storage_note',
    'this can teleport items from your backpack , or other storage devices worn closely on your body such as weapon sheathes , as long as you are touching the outside of that storage ( including though clothing or armor )',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_teleport_instead_of_walking',
    'once during your turn , you can teleport horizontally instead of walking',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_teleport_costs_movement',
    'teleporting a given distance costs movement equal to that distance',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_teleport_fail_expends_movement',
    'if this teleportation fails for any reason , you still expend that movement',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_teleport_swap_targets',
    "if you hit both targets , they each teleport into each other's location",
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_teleport_invalid_fails_both',
    'if the teleportation is invalid for either target , it fails for both targets',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_teleport_not_teleport_effect',
    'this looks and behaves similarly to teleportation , but it is not a teleportation effect and does not require line of sight or line of effect',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_teleport_no_los_loe',
    'you do not need line of sight or line of effect for this teleportation',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_teleport_zone_trigger',
    'while the zone is active , whenever an enemy teleports into or out of the area , you repeat this attack against them',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'zone',
    }),
  ),
];
