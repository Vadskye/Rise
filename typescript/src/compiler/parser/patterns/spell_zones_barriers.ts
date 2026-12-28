/**
 * Spell walls, barriers, persistent zones, expanding storm radii, and
 * undergrowth/terrain patterns (Layer 3, pure).
 * Combined into a single validated registry in `parser/clause_patterns.ts`.
 */

import type { PatternDef } from '@src/compiler/pattern_dsl';
import { intCapture, pat, type ParsedClauseItem } from '@src/compiler/parser/patterns/shared';

/** Spell wall, barrier, persistent zone, and undergrowth pattern definitions. */
export const SPELL_ZONE_BARRIER_PATTERNS: readonly PatternDef<ParsedClauseItem>[] = [
  // --- Wall & barrier creation ---
  pat(
    'zone_create_wall_of_magical_energy',
    'you create a {size:areaSize} wall of magical energy within {range:rangeBand} range',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
    }),
    { priorityGroup: 'zone_create_wall', priority: 10 },
  ),
  pat(
    'zone_create_wall_of_element',
    'you create a {size:areaSize} wall of {mat:wind|water|light|fire|darkness|thorns|stone|ice|force} within {range:rangeBand} range',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
    }),
    { priorityGroup: 'zone_create_wall', priority: 10 },
  ),
  pat(
    'zone_create_wall_of_whirling_blades',
    'you create a {size:areaSize} wall of whirling blades within {range:rangeBand} range',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'barrier',
    }),
    { priorityGroup: 'zone_create_wall', priority: 10 },
  ),
  pat(
    'zone_create_bare_wall',
    'you create a {size:areaSize} wall within {range:rangeBand} range',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
    }),
    { priorityGroup: 'zone_create_wall', priority: 2 },
  ),

  // --- Visibility & sight obstruction ---
  pat(
    'zone_wall_shimmering_no_sight',
    'the {subj:wall|sphere} is visible as a shimmering magical {shape:membrane|field} that does not block sight',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
      obstructsSight: false,
    }),
  ),
  pat(
    'zone_wall_clear_ice_no_sight',
    'the wall is visible as a wall of smooth , clear ice that does not block sight',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
      obstructsSight: false,
    }),
  ),
  pat(
    'zone_clear_ice_no_sight',
    'it is visible as smooth , clear ice that does not block sight',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
      obstructsSight: false,
    }),
  ),
  pat(
    'zone_wall_solid_block',
    'the wall is visible as a solid block of {mat:light|darkness}',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
      obstructsSight: true,
    }),
  ),
  pat(
    'zone_wall_no_block_passage_or_sight',
    'it does not block passage or significantly obstruct sight',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
      blocksPassage: false,
      obstructsSight: false,
    }),
  ),
  pat(
    'zone_wall_blocks_all_vision',
    'it blocks all forms of vision , including darkvision , but does not block senses like blindsight that do not require the use of eyes',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
      obstructsSight: true,
    }),
  ),
  pat(
    'zone_wall_blocks_ordinary_vision',
    'it blocks ordinary vision and low-light vision , but creatures with active darkvision can see through the wall normally',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
      obstructsSight: true,
    }),
  ),
  pat('zone_wall_sight_distorted', 'sight through the wall is possible , though distorted', () => ({
    kind: 'zone_barrier_spec',
    barrierKind: 'wall',
    obstructsSight: false,
  })),

  // --- Pass-blocking & passage rules ---
  pat(
    'zone_nothing_can_pass_through',
    'nothing can pass through the {subj:wall|sphere|cylinder} until it is destroyed',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'barrier',
      blocksPassage: true,
    }),
  ),
  pat(
    'zone_does_not_inhibit_passage',
    'it does not inhibit the passage of objects or creatures',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
      blocksPassage: false,
    }),
  ),
  pat(
    'zone_creatures_pass_extra_move',
    'creatures can pass through the wall [unharmed: unharmed] , though it costs {cost:int} extra feet of movement to move through the wall',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
      blocksPassage: false,
    }),
  ),
  pat(
    'zone_wall_impassable_to_magic',
    'objects , creatures , and mundane abilities can pass through the wall freely , but any magical ability treats the wall as an impassable barrier',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'barrier',
      blocksPassage: true,
    }),
  ),
  pat(
    'zone_wall_reactive_attack_pass_through',
    '[inAdd: in addition ,] whenever {subj:something|anything} passes through the wall , [youWord: you] make a reactive attack vs . {def1:defense} [hasDef2: and {def2:defense}] against it',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'barrier',
    }),
  ),
  pat(
    'zone_wall_reactive_attack_pass_through_dup',
    '[inAdd: in addition ,] whenever {subj:something|anything} passes through the the wall , [youWord: you] make a reactive attack vs . {def1:defense} [hasDef2: and {def2:defense}] against it',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'barrier',
    }),
  ),
  pat(
    'zone_wall_reactive_attack_creature_pass_through_dup',
    '[inAdd: in addition ,] whenever a creature passes through the the wall , [youWord: you] make a reactive attack vs . {def1:defense} [hasDef2: and {def2:defense}] against it',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'barrier',
    }),
  ),

  // --- HP formulas, destruction & reformation rules ---
  pat(
    'zone_hp_it_twice_power',
    'it has hit points equal to twice [timesDup: times] your power [destroyed: , and is destroyed when its hit points become negative]',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
      hpFormula: 'twice_power',
    }),
  ),
  pat(
    'zone_hp_obj_twice_power',
    'the {subj:wall|cylinder|cage} has hit points equal to twice [timesDup: times] your power [destroyed: , and is destroyed when its hit points become negative]',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
      hpFormula: 'twice_power',
    }),
  ),
  pat(
    'zone_hp_it_power',
    'it has hit points equal to your power [destroyed: , and is destroyed when its hit points become negative]',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
      hpFormula: 'power',
    }),
  ),
  pat(
    'zone_hp_obj_power',
    'the {subj:wall|cylinder} has hit points equal to your power [destroyed: , and is destroyed when its hit points become negative]',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
      hpFormula: 'power',
    }),
  ),
  pat(
    'zone_hp_cylinder_whole_power',
    'the cylinder as a whole has hit points equal to your power [destroyed: , and is destroyed when its hit points become negative]',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
      hpFormula: 'power',
    }),
  ),
  pat(
    'zone_hp_it_fixed_mult_power',
    'it has hit points equal to {mult:int} times your power [destroyed: , and is destroyed when its hit points become negative]',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
      hpFormula: 'fixed',
    }),
  ),
  pat(
    'zone_hp_obj_fixed_mult_power',
    'the {subj:wall|cage} has hit points equal to {mult:int} times your power [destroyed: , and is destroyed when its hit points become negative]',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
      hpFormula: 'fixed',
    }),
  ),
  pat(
    'zone_hp_twice_power_ice_crystal',
    'if you spent an ice crystal , the wall has hit points equal to twice your power instead',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
      hpFormula: 'twice_power',
    }),
  ),
  pat(
    'zone_wall_reforms_next_turn',
    'when the wall is destroyed , it automatically reforms at the end of your next turn , ignoring any occupied spaces that would block the wall from reforming',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
    }),
  ),
  pat(
    'zone_cylinder_reforms_next_turn',
    'when the cylinder is destroyed , it automatically reforms at the end of your next turn , ignoring any occupied spaces that would block it from reforming',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
    }),
  ),

  // --- Ranged penalty through walls, cover, thickness & prerequisites ---
  pat(
    'zone_ranged_penalty_through',
    '[however: however ,] [inAdd: in addition ,] ranged strikes that pass through the wall take a - {penalty:int} accuracy penalty',
    (m) => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
      rangedPenaltyThrough: -intCapture(m, 'penalty'),
    }),
  ),
  pat(
    'zone_wall_cover_no_damage',
    'the wall provides cover against attacks made through it , though it takes no damage from attacks that hit it',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'barrier',
    }),
  ),
  pat(
    'zone_wall_cover_and_concealment',
    'the wall provides both cover and concealment to targets on the opposite side of the wall',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
    }),
  ),
  pat(
    'zone_wall_cover_not_fully_sight',
    'it provides cover to attacks made through the wall , but does not fully block sight',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
      obstructsSight: false,
    }),
  ),
  pat(
    'zone_wall_thickness',
    'the wall is {thickness:int} inches thick [permeable: , but permeable]',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
    }),
  ),
  pat('zone_wall_prereq_grounded', 'every square of the wall must be grounded', () => ({
    kind: 'zone_barrier_spec',
    barrierKind: 'wall',
  })),
  pat(
    'zone_wall_prereq_arable_earth',
    'the base of at least half of the wall must be in arable earth',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
    }),
  ),
  pat(
    'zone_wall_stone_double_hp',
    'if the entire wall is directly supported by stone , its hit points are doubled',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
      hpFormula: 'twice_power',
    }),
  ),
  pat(
    'zone_wall_share_space_note',
    'generally , this is only possible for large or larger creatures',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'barrier',
    }),
  ),

  // --- Persistent zones & expanding storm radii ---
  pat('zone_create_storm_around_you', 'you create a dust storm in a zone around you', () => ({
    kind: 'zone_barrier_spec',
    barrierKind: 'zone',
    growsOverTime: true,
  })),
  pat(
    'zone_area_increases_over_time',
    'the area affected by the {subj:storm|volcano} increases over time',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'zone',
      growsOverTime: true,
    }),
  ),
  pat(
    'zone_grows_radius_progression',
    'it affects a {s1:areaSize} radius [zoneWord: zone] in the first turn , a {s2:areaSize} radius in the second turn , and a {s3:areaSize} radius in all subsequent turns',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'zone',
      growsOverTime: true,
    }),
  ),
  pat(
    'zone_area_changes_affect_all_equally',
    "any effect which increases or changes this spell's area affects all of its areas equally , not just the area in the first turn",
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'zone',
      growsOverTime: true,
    }),
  ),

  // --- Undergrowth / Bramblepatch / terrain ---
  pat(
    'zone_choose_unattended_earth_zone',
    'choose {count:int} unattended , nonmagical {size:areaSize} radius zone of earth within {range:rangeBand} range',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'undergrowth',
    }),
  ),
  pat(
    'zone_brambles_light_undergrowth',
    'brambles and similar small plants grow in the area , making it light undergrowth',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'undergrowth',
    }),
  ),
  pat(
    'zone_upgrade_light_to_heavy_undergrowth',
    'if it was already light undergrowth , it becomes heavy undergrowth instead',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'undergrowth',
    }),
  ),
  pat(
    'zone_adjacent_light_undergrowth',
    'a field of light undergrowth spreads on the ground in all squares adjacent to the wall',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'undergrowth',
    }),
  ),
  pat(
    'zone_becomes_covered_light_undergrowth',
    'when you do , that area becomes covered in light undergrowth',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'undergrowth',
    }),
  ),
  pat(
    'zone_patch_light_or_heavy_undergrowth',
    'the patch becomes light undergrowth if there was no undergrowth there , and any existing light undergrowth becomes heavy undergrowth',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'undergrowth',
    }),
  ),
  pat('zone_web_difficult_terrain', 'the web makes the area difficult terrain', () => ({
    kind: 'zone_barrier_spec',
    barrierKind: 'zone',
  })),
  pat(
    'zone_fog_concealment',
    'the fog provides concealment for anything within or seen through the area',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'zone',
      obstructsSight: true,
    }),
  ),
];
