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
    { priorityGroup: 'zone_hp_it_fixed_mult_power', priority: 10 },
  ),
  pat(
    'zone_hp_it_fixed_mult_power_it',
    'it has hit points equal to {mult:int} times your power , and it is destroyed when its hit points become negative',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'wall',
      hpFormula: 'fixed',
    }),
    { priorityGroup: 'zone_hp_it_fixed_mult_power', priority: 20 },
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

  // --- River, geyser, fog, planar rupture, slowtime, frost, ice globe ---
  pat(
    'spell_bz_create_river_line',
    'you create a continuous river of water in a {size:areaSize} , {width:int} ft . wide line-shaped zone from you',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone' }),
  ),
  pat(
    'spell_bz_water_flows_direction',
    'the water flows in a direction that you choose when you cast the spell',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone' }),
  ),
  pat(
    'spell_bz_create_geyser_line',
    'you create a geyser in a {size:areaSize} , {width:int} ft . wide vertical line-shaped zone within {range:rangeBand} range',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone' }),
  ),
  pat(
    'spell_bz_fog_cloud_appears',
    'a cloud of fog appears in a {size:areaSize} radius zone within {range:rangeBand} range',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone', obstructsSight: true }),
  ),
  pat(
    'spell_bz_fog_difficult_terrain',
    "in addition , the fog's area is difficult terrain",
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone' }),
  ),
  pat(
    'spell_bz_astral_disruption_zone',
    'in addition , you create a zone of astral disruption in a {size:areaSize} radius around you that persists briefly',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone' }),
  ),
  pat(
    'spell_bz_planar_rupture_zone',
    'you create a chaotic planar rupture in a {size:areaSize} radius zone within {range:rangeBand} range',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone' }),
  ),
  pat(
    'spell_bz_planar_rupture_location',
    'you create a chaotic planar rupture at a location within {range:rangeBand} range',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone', growsOverTime: true }),
  ),
  pat('spell_bz_area_increases_over_time', 'its area increases over time', () => ({
    kind: 'zone_barrier_spec',
    barrierKind: 'zone',
    growsOverTime: true,
  })),
  pat(
    'spell_bz_slowtime_field_zone',
    'you create a field of slowed time in a {size:areaSize} radius zone within {range:rangeBand} range',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone' }),
  ),
  pat(
    'spell_bz_injured_slowed_in_area',
    'all injured creatures are slowed while they are in the area',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone' }),
  ),
  pat(
    'spell_bz_frost_bomb_zone',
    'you create a {size:areaSize} radius zone of growing cold within {range:rangeBand} range',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone', growsOverTime: true }),
  ),
  pat(
    'spell_bz_brief_radius_zone',
    'you briefly create a {size:areaSize} radius zone within {range:rangeBand} range',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone' }),
  ),
  pat(
    'spell_bz_ice_lattice_cover',
    'a thin lattice of ice fills the area , providing cover to everything in the area and making it difficult terrain',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone' }),
  ),
  pat(
    'spell_bz_attack_ignores_spell_cover',
    'this attack ignores the cover provided by this spell',
    () => ({ kind: 'unmodeled_domain', domain: 'modifier_rule' }),
  ),
  pat(
    'spell_bz_create_ice_cylinder',
    'you create a cylinder of ice in a {size:areaSize} radius cylinder-shaped zone within {range:rangeBand} range',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'barrier' }),
  ),
  pat(
    'spell_bz_cylinder_fails_occupied',
    'the cylinder fails to form in any occupied space , but its walls fill in the space as much as possible',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'barrier' }),
  ),

  // --- Web, caltrops, dagger cloud, grease, cage, sphere, powderkeg, sawblade ---
  pat(
    'spell_bz_fill_zone_with_webs',
    'you fill a {size:areaSize} radius zone within {range:rangeBand} range with webs',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone' }),
  ),
  pat(
    'spell_bz_destroyed_by_fire',
    'if it takes damage from a fire ability , it is immediately destroyed',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone' }),
  ),
  pat(
    'spell_bz_create_caltrops',
    'you create exceptionally sharp caltrops in up to {count:int} unoccupied squares on solid ground within {range:rangeBand} range',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone' }),
  ),
  pat(
    'spell_bz_noticed_awareness_dv',
    'they can generally be noticed with a difficulty value {dv:int} awareness check',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone' }),
  ),
  pat(
    'spell_bz_caltrops_reactive_attack',
    'whenever a grounded creature moves into any of the squares , unless the creature moves at half speed to avoid the danger , you make a reactive attack vs . {def1:defense} against them',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone' }),
  ),
  pat(
    'spell_bz_caltrops_unusual_anatomy',
    'caltrops may not be effective against creatures with an unusual anatomy',
    () => ({ kind: 'unmodeled_domain', domain: 'non_combat_utility' }),
  ),
  pat(
    'spell_bz_dagger_cloud_zone',
    'when you cast this spell , a cloud of flying daggers appears in a {size:areaSize} radius zone within {range:rangeBand} range',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone' }),
  ),
  pat(
    'spell_bz_coat_zone_in_grease',
    'you briefly coat everything in a {size:areaSize} radius zone within {range:rangeBand} range in grease',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone' }),
  ),
  pat(
    'spell_bz_choose_ally_size_or_smaller',
    'choose yourself or {count:int} {size:areaSize} or smaller ally within {range:rangeBand} range',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'barrier' }),
  ),
  pat(
    'spell_bz_create_metal_cage',
    'you create a metal cage around the target in its space',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'barrier' }),
  ),
  pat(
    'spell_bz_cage_bar_gap',
    'the cage has a {gap:int} inch gap between its bars , allowing the target to see and be seen by creatures outside of the cage',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'barrier', obstructsSight: false }),
  ),
  pat(
    'spell_bz_no_block_los_provides_cover',
    'this does not block line of sight or line of effect , but it provides cover',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'barrier', obstructsSight: false }),
  ),
  pat(
    'spell_bz_fails_if_other_creature_in_space',
    "if another creature is in the target's space when this spell is cast , this spell fails without effect",
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'barrier' }),
  ),
  pat(
    'spell_bz_entrapping_sphere_appears',
    'a sphere of magical energy appears around the target in its space',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'barrier' }),
  ),
  pat(
    'spell_bz_prevents_loe_outside',
    'this prevents the target from having line of effect to anything outside of the area',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'barrier', blocksPassage: true }),
  ),
  pat(
    'spell_bz_field_hp_twice_power',
    'the field as a whole has hit points equal to twice your power',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'barrier', hpFormula: 'twice_power' }),
  ),
  pat('spell_bz_sphere_hp_doubled', "the sphere's hit points are doubled", () => ({
    kind: 'zone_barrier_spec',
    barrierKind: 'barrier',
    hpFormula: 'twice_power',
  })),
  pat(
    'spell_bz_create_powderkeg',
    'you create a {size:areaSize} powderkeg on the ground within {range:rangeBand} range',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone' }),
  ),
  pat(
    'spell_bz_powderkeg_hp_sustain',
    'the powderkeg has {hp:int} hit points , and it automatically takes {dmg:int} damage whenever you sustain this spell',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone', hpFormula: 'fixed' }),
  ),
  pat(
    'spell_bz_powderkeg_explode_trigger',
    'it explodes when it reaches {hp:int} hit points , or when it takes any damage from a fire attack',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone' }),
  ),
  pat(
    'spell_bz_powderkeg_explode_attack',
    'when it explodes , make an attack vs . {def1:defense} and {def2:defense} against everything within a {size:areaSize} radius of it',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone' }),
  ),
  pat(
    'spell_bz_powderkeg_dismiss_others',
    'when you cast this spell , any other powderkegs you have created with it are immediately dismissed',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone' }),
  ),
  pat(
    'spell_bz_create_sawblade_zone',
    'you create a sawblade in a {size:areaSize} radius zone within {range:rangeBand} range',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone' }),
  ),

  // --- Light fields, pillars, illumination, auras & line bending ---
  pat(
    'spell_bz_create_light_field',
    'you create a field of light in a {size:areaSize} radius zone from your location',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone' }),
  ),
  pat(
    'spell_bz_create_kaleidoscopic_zone',
    'you create a {size:areaSize} radius zone of multicolored patterns within {range:rangeBand} range',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone' }),
  ),
  pat(
    'spell_bz_only_bright_illumination',
    'this has no immediate effect other than creating bright illumination in the area',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone' }),
  ),
  pat(
    'spell_bz_choose_cylinders',
    'choose up to {count:int} {size:areaSize} radius cylinder-shaped areas within {range:rangeBand} range',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone' }),
  ),
  pat('spell_bz_each_cylinder_height', 'each cylinder is {height:int} feet high', () => ({
    kind: 'zone_barrier_spec',
    barrierKind: 'zone',
  })),
  pat(
    'spell_bz_attack_all_in_any_areas',
    'make an attack vs . {def1:defense} against all creatures in any of those areas',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone' }),
  ),
  pat(
    'spell_bz_overlap_no_multi_attack',
    'the areas can overlap , but this does not allow you to make multiple attacks against the same creature',
    () => ({ kind: 'unmodeled_domain', domain: 'modifier_rule' }),
  ),
  pat(
    'spell_bz_brilliant_illum_radius',
    '[lead: in addition ,|when you cast this spell ,|whether you hit or miss ,] brilliant illumination briefly fills a {radius:int} foot radius [eman: emanation] {prep:around|from} {adj:the|each|that} area',
    () => ({ kind: 'unmodeled_domain', domain: 'non_combat_utility' }),
  ),
  pat(
    'spell_bz_brilliant_illum_radius_you',
    '[lead: in addition ,|when you cast this spell ,|whether you hit or miss ,] brilliant illumination briefly fills a {radius:int} foot radius [eman: emanation] around you',
    () => ({ kind: 'unmodeled_domain', domain: 'non_combat_utility' }),
  ),
  pat(
    'spell_bz_brilliant_illum_line',
    'whether you hit or miss , brilliant illumination briefly fills a {radius:int} foot radius around a {width:int} ft . wide straight line between you and the target',
    () => ({ kind: 'unmodeled_domain', domain: 'non_combat_utility' }),
  ),
  pat(
    'spell_bz_brilliant_illum_start_end',
    'a blast of brilliant illumination fills a {radius:int} foot radius around both your starting location and your ending location',
    () => ({ kind: 'unmodeled_domain', domain: 'non_combat_utility' }),
  ),
  pat(
    'spell_bz_surrounded_illum_emanation',
    'you are surrounded by a {size:areaSize} radius emanation of brilliant illumination',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone' }),
  ),
  pat(
    'spell_bz_aura_enter_reactive',
    'whenever an enemy enters that area , make a reactive attack vs . {def1:defense} against them',
    () => ({ kind: 'zone_barrier_spec', barrierKind: 'zone' }),
  ),
  pat(
    'spell_bz_line_bend_angle',
    'you can make the line bend at a {deg:int} degree angle once during its length',
    () => ({ kind: 'unmodeled_domain', domain: 'modifier_rule' }),
  ),
  pat(
    'spell_bz_include_no_los_loe',
    'this can allow it to include areas that you do not have line of sight or line of effect to',
    () => ({ kind: 'unmodeled_domain', domain: 'modifier_rule' }),
  ),
  pat(
    'spell_bz_light_radius_scaled',
    'all of your abilities and equipment that create light have their light radius {mult:doubled|tripled}',
    () => ({ kind: 'unmodeled_domain', domain: 'non_combat_utility' }),
  ),
  pat(
    'spell_bz_includes_mundane_torches',
    'this includes mundane equipment you carry , such as torches',
    () => ({ kind: 'unmodeled_domain', domain: 'non_combat_utility' }),
  ),
];
