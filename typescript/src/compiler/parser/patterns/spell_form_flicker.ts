/**
 * Spell form-shift, air/water/ice walking, liquid motion, Astral Expanse
 * flicker/banishment, size-category shift, natural weapon tentacle/stonefist,
 * gravity ground-bind, shadowstep, and flourishing grass patterns (Layer 3, pure).
 * Combined into a single validated registry in `parser/clause_patterns.ts`.
 */

import type { PatternDef } from '@src/compiler/pattern_dsl';
import {
  defenseList,
  effectCapture,
  intCapture,
  parseDiceToken,
  pat,
  strCapture,
  toRangeBandCode,
  toRiseDefense,
  type ParsedClauseItem,
  type SpellUnmodeledDomainKind,
} from '@src/compiler/parser/patterns/shared';

const dom = (
  id: string,
  tpl: string,
  domain: SpellUnmodeledDomainKind,
): PatternDef<ParsedClauseItem> => pat(id, tpl, () => ({ kind: 'unmodeled_domain', domain }));

const zone = (
  id: string,
  tpl: string,
  barrierKind: 'wall' | 'barrier' | 'zone' | 'undergrowth',
  obstructsSight?: boolean,
): PatternDef<ParsedClauseItem> =>
  pat(id, tpl, () => ({
    kind: 'zone_barrier_spec',
    barrierKind,
    ...(obstructsSight ? { obstructsSight } : {}),
  }));

/** Spell form-shift, flicker, tentacle/stonefist, earthbind, and shadowstep patterns. */
export const SPELL_FORM_FLICKER_PATTERNS: readonly PatternDef<ParsedClauseItem>[] = [
  // --- Walking on air / water / ice trails ---
  pat('spell_air_walk_above_ground', 'you can walk on air up to a foot above the ground', () => ({
    kind: 'unmodeled_domain',
    domain: 'movement_mode',
  })),
  pat(
    'spell_air_walk_ignore_difficult_terrain',
    'this allows you to ignore difficult terrain from all sources other than creature abilities',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_air_walk_height_insufficient',
    'the extra height is insufficient to change your space in battle',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat('spell_skate_walk_on_water', 'you can move on top of water as if it were land', () => ({
    kind: 'unmodeled_domain',
    domain: 'movement_mode',
  })),
  pat(
    'spell_skate_other_liquids',
    'this also works on other liquids that can be frozen like water',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_skyskate_leave_ice_trail',
    'whenever you move using your walk speed , you can leave a trail of ice behind you',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat('spell_skyskate_ice_lasts_briefly', 'the ice lasts briefly before disappearing', () => ({
    kind: 'unmodeled_domain',
    domain: 'movement_mode',
  })),
  pat(
    'spell_skyskate_walk_thin_air',
    'while you are leaving a trail of ice behind you , you can move into thin air by walking on your own ice trail , just as if it was solid ground',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_skyskate_fall_when_disappears',
    'if you are still standing on your own ice trail when it disappears , you fall',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_skyskate_followers_use_trail',
    'creatures following closely behind you while you move may also be able to use your ice trail',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_skyskate_large_break_trail',
    'however , most {size:areaSize} or larger creatures will break the ice trail if they step onto it , which may cause both of you to fall',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),

  // --- Moving through creatures (phasestep) ---
  pat(
    'spell_phasestep_move_through_creatures',
    'when you move using your speed , you can move through creatures freely',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_phasestep_end_unoccupied',
    'you must still end your movement in an unoccupied space',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_phasestep_no_help_if_unable',
    'if you are not able to move normally , such as if you are grappled , this spell does not help you',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_phasestep_through_mundane_objects',
    'you can also move through mundane , inanimate objects that are no more than {inches:int} inches thick',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),

  // --- Liquid-form motion (fluid motion) ---
  pat(
    'spell_fluid_motion_shapeshift',
    'when you move using your speed , you can shapeshift into a rushing flow of water with a volume roughly equal to your normal volume until your movement is complete',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_fluid_motion_once_and_return',
    'you can only transform into water in this way once during your movement , and you return to your normal form at the end of the movement',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_fluid_motion_move_where_water',
    'while transformed into water , you may move wherever water could go',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_fluid_motion_no_other_actions',
    'however , you cannot take other actions , such as jumping , attacking , or casting spells',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_fluid_motion_slope_speed',
    'your speed is halved when moving up a steep slope and doubled when moving down a steep slope',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_fluid_motion_through_enemies',
    'you may move through squares occupied by enemies without penalty',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_fluid_motion_stop_grappled',
    'when you transform into water , you stop being grappled',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_fluid_motion_split_reform',
    'if the water is split , you may reform from anywhere the water has reached , to as little as a single ounce of water',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_fluid_motion_not_even_ounce',
    'if not even an ounce of water exists contiguously , your body reforms from all of the largest available sections of water , cut into pieces of appropriate size',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat('spell_fluid_motion_usually_die', 'this usually causes you to die', () => ({
    kind: 'unmodeled_domain',
    domain: 'movement_mode',
  })),

  // --- Astral Expanse flicker / banishment / refuge / instability / translocation ---
  pat(
    'spell_astral_flicker_target_if_injured',
    'if the target is injured , it flickers to a nearby safe location in the astral expanse',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_astral_flicker_target_into',
    'you flicker the target into a nearby safe location in the astral expanse',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_astral_no_return_until_end_next_turn',
    'it does not return until the end of your next turn',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_astral_immune_after_return',
    'after it returns , it becomes immune to flickering in this way until it finishes a short rest',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_astral_teleport_target_feet',
    'you teleport the target up to {feet:int} feet',
    (m) => ({
      kind: 'spatial_rider',
      rider: { kind: 'teleport_feet', feet: intCapture(m, 'feet') },
    }),
    { priorityGroup: 'spell_teleport', priority: 15 },
  ),
  pat(
    'spell_astral_return_damage_half_power',
    'when it returns , it takes {dice:dice} damage + half power',
    (m) => ({
      kind: 'damage_formula',
      formula: { dice: parseDiceToken(strCapture(m, 'dice')), powerFactor: 0.5 },
    }),
    { priorityGroup: 'spell_return_damage', priority: 15 },
  ),
  pat(
    'spell_astral_return_damage_per_power_doubled',
    'when it returns , it takes {dice:dice} damage plus {perDie:dice} per {powerPer:int} power , and any extra damage is doubled',
    (m) => ({
      kind: 'damage_formula',
      formula: {
        dice: parseDiceToken(strCapture(m, 'dice')),
        powerPerDie: {
          die: parseDiceToken(strCapture(m, 'perDie')),
          powerPer: intCapture(m, 'powerPer'),
        },
        doubleExtraDamage: true,
      },
    }),
    { priorityGroup: 'spell_return_damage', priority: 15 },
  ),
  pat(
    'spell_astral_instability_start_turn',
    'at the start of your turn , you may flicker to a nearby safe location in the astral expanse as a free action',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat('spell_astral_instability_no_return', 'you do not return until your next turn', () => ({
    kind: 'unmodeled_domain',
    domain: 'movement_mode',
  })),
  pat(
    'spell_astral_instability_brief_cooldown',
    "after you flicker in this way , you briefly can't flicker with this ability",
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_astral_targets_cannot_be_modified',
    'the number of targets affected by this spell cannot {verb:be|by} modified by abilities',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'modifier_rule',
    }),
  ),
  pat(
    'spell_astral_refuge_choose_target',
    'choose yourself or {count:int} {size:areaSize} or smaller ally or unattended object within {range:rangeBand} range',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_astral_refuge_choose_turns',
    'when you cast this spell , you choose how many turns the target spends in the astral expanse , up to a maximum of {maxTurns:int} turns',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat('spell_astral_refuge_returns_last_turn', 'it returns at the end of the last turn', () => ({
    kind: 'unmodeled_domain',
    domain: 'movement_mode',
  })),

  // --- Size category increases / decreases (divine might, enlarge, shrink) ---
  pat(
    'spell_size_increases_by',
    'your size {dir:increases|decreases} by {count:int} size {noun:category|categories} [hasLimit: , to a {limitKind:minimum|maximum} of {limitSize:tiny|small|medium|large|huge|gargantuan}]',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'natural_weapon_form',
    }),
  ),
  pat(
    'spell_size_increase_stat_summary_increasing',
    'increasing your size gives you a + {str:int} bonus to strength for the purpose of determining your weight limits , a - {ref:int} penalty to your reflex defense , and a - {stealth:int} penalty to [hasYour: your] stealth [hasSkill: skill]',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'natural_weapon_form',
    }),
  ),
  pat(
    'spell_size_increase_stat_summary_this',
    'this gives you a + {str:int} bonus to strength for the purpose of determining your weight limits , a - {ref:int} penalty to your reflex defense , and a - {stealth:int} penalty to [hasYour: your] stealth [hasSkill: skill]',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'natural_weapon_form',
    }),
  ),

  // --- Natural weapons: aqueous tentacles, octopus tentacles, stonefist ---
  pat(
    'spell_aqueous_tentacle_replace_hand',
    'you gain an aqueous tentacle that replaces {count:int} of your free hands',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'natural_weapon_form',
    }),
  ),
  pat(
    'spell_aqueous_tentacle_free_hand_reach',
    'you can still use it as a free hand with no loss of dexterity , allowing you to manipulate objects up to {feet:int} feet away from you',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'natural_weapon_form',
    }),
  ),
  pat(
    'spell_octopus_tentacles_not_dextrous',
    'the tentacles are not dextrous enough to function as free hands',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'natural_weapon_form',
    }),
  ),
  pat(
    'spell_octopus_tentacles_attack_all',
    'whenever you make a strike with the tentacles , you can attack with all of the tentacles at once , with each tentacle attacking a different target',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'natural_weapon_form',
    }),
  ),
  pat(
    'spell_octopus_tentacles_dual_strikes',
    'alternately , you can make dual strikes with the tentacles',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'natural_weapon_form',
    }),
  ),
  pat(
    'spell_octopus_tentacles_no_combine_dual',
    'you cannot make dual strikes by combining the tentacles with any other weapon',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'natural_weapon_form',
    }),
  ),
  pat(
    'spell_stonefist_replace_hand',
    'you gain a stonefist natural weapon that replaces {count:int} of your free hands',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'natural_weapon_form',
    }),
  ),
  pat(
    'spell_stonefist_stats',
    'the weapon deals {dice:dice} bludgeoning damage and has the impact and resonating weapon tags',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'natural_weapon_form',
    }),
  ),

  // --- Gravity / ground-bind (earthbind) ---
  pat(
    'spell_earthbind_attack',
    'make an attack vs . {def1:defense} against up to {count:int} creatures within {range:rangeBand} range that are no more than {feet:int} feet above a stable surface that could support their weight',
    (m) => ({
      kind: 'attack_single',
      defenses: defenseList(m),
      range: toRangeBandCode(strCapture(m, 'range')),
    }),
    { priorityGroup: 'attack_vs', priority: 16 },
  ),
  pat(
    'spell_earthbind_double_gravity',
    'as a condition , the target is pulled towards the ground with great force , approximately doubling the gravity it experiences',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_earthbind_no_fly_glide_half_jump',
    'it is unable to use any fly speed or glide speed , and its jump distance is halved',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_earthbind_stand_full_speed',
    'standing up from a prone position costs its full speed rather than only half its speed',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_earthbind_slowed_while_injured',
    'as part of the same condition , the target is also slowed while it is injured',
    () => ({
      kind: 'target_effect',
      effect: 'slowed',
      duration: 'condition',
    }),
  ),
  pat(
    'spell_earthbind_might_check_start_turn',
    'at the start of its turn , the target can make a dv {dv:int} might check',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_earthbind_might_check_success',
    'success means that it stops being slowed during that turn',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),

  // --- Shadowstep ---
  pat('spell_shadowstep_no_verbal', 'it has no verbal components', () => ({
    kind: 'casting_meta',
  })),
  pat(
    'spell_shadowstep_teleport_location',
    'you teleport into an unoccupied location within {range:rangeBand} range on a stable surface that can support your weight',
    () => ({
      kind: 'spatial_rider',
      rider: { kind: 'teleport_feet', feet: 0 },
    }),
    { priorityGroup: 'spell_teleport', priority: 15 },
  ),
  pat(
    'spell_shadowstep_must_be_shadowed',
    'if you would not be shadowed in that location , this teleportation fails without effect',
    () => ({
      kind: 'casting_meta',
      shadowedRequired: true,
    }),
  ),
  pat(
    'spell_shadowstep_silent',
    'unlike most teleportation effects , both your departure and arrival with this spell are silent',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'movement_mode',
    }),
  ),
  pat(
    'spell_shadowstep_strike_at_destination',
    'you can also make a strike at your destination',
    () => ({
      kind: 'strike',
      isMelee: true,
      isDualStrike: false,
      strikeCount: 1,
    }),
  ),

  // --- Flourishing grass ---
  pat(
    'spell_flourishing_grass_extend',
    'at the start of your turn , you may choose to cause grass to extend out onto the ground in your space as a free action',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'non_combat_utility',
    }),
  ),
  pat(
    'spell_flourishing_grass_disappears',
    'whenever your location changes by any means , the grass disappears',
    () => ({
      kind: 'unmodeled_domain',
      domain: 'non_combat_utility',
    }),
  ),

  // --- Poisons, acid, fungus, shadow magic, plants, entangle, vines, spikefruit, seeds, blight, treeseal, thorns ---
  ...(
    [
      [
        'spell_ff_poison_lose_hp',
        'this process causes you to lose {n:int} hit point',
        'resource_economy',
      ],
      [
        'spell_ff_acidic_adj',
        'whenever you [lose: lose] hit points , make a reactive attack vs . {def1:defense} and {def2:defense} against all enemies adjacent to you',
        'modifier_rule',
      ],
      [
        'spell_ff_acidic_rad',
        'whenever you [lose: lose] hit points , make a reactive attack vs . {def1:defense} and {def2:defense} against all enemies in a {size:areaSize} radius from you',
        'modifier_rule',
      ],
      [
        'spell_ff_extra_dmg_corr',
        'any extra damage applies to both the initial damage and the corrosion',
        'modifier_rule',
      ],
      [
        'spell_ff_acid_breath',
        'for the duration of this spell , you can breathe acid like a dragon as a standard action',
        'natural_weapon_form',
      ],
      [
        'spell_ff_acid_breath_atk',
        'when you do , make an attack vs . {def1:defense} and {def2:defense} against everything in a {size:areaSize} cone from you',
        'natural_weapon_form',
      ],
      [
        'spell_ff_fungus_cover',
        'the target becomes covered in {kind:fear-inducing|devouring} fungus as a condition',
        'modifier_rule',
      ],
      [
        'spell_ff_fungus_fright',
        'it becomes {eff:effect} of you and all other sources of fungus',
        'modifier_rule',
      ],
      [
        'spell_ff_fungus_scrape',
        'the condition can be removed if the target makes a difficulty value {dv:int} dexterity check as a move action to scrape off the fungus',
        'modifier_rule',
      ],
      [
        'spell_ff_fungus_panic',
        'the target is also {eff:effect} by you and all other sources of fungus until your next turn',
        'modifier_rule',
      ],
      [
        'spell_ff_fungus_double',
        'all damage from the condition is doubled , not just the initial damage',
        'modifier_rule',
      ],
      [
        'spell_ff_darkvision_gain',
        'you gain darkvision with a range of {feet:int} feet',
        'non_combat_utility',
      ],
      [
        'spell_ff_darkvision_inc',
        'if you already have darkvision from another source , you instead increase the range of your darkvision by {feet:int} feet',
        'non_combat_utility',
      ],
      [
        'spell_ff_darkfriend_dim',
        'in addition , bright illumination reaching you is dimmed to be no brighter than dim illumination',
        'non_combat_utility',
      ],
      [
        'spell_ff_darkfriend_sun',
        'this means your darkvision is never disabled by bright illumination , and you are never considered to be in natural sunlight',
        'non_combat_utility',
      ],
      [
        'spell_ff_darkfriend_beyond',
        'however , [youWord: you] can only see dimly beyond the range of your darkvision',
        'non_combat_utility',
      ],
      [
        'spell_ff_darkfriend_color',
        'the dimming effect from this spell makes you appear less colorful to observers , but it is insufficient to grant you concealment',
        'non_combat_utility',
      ],
      [
        'spell_ff_dark_grasp',
        'as a condition , the target treats all areas of dim illumination as difficult terrain',
        'movement_mode',
      ],
      [
        'spell_ff_dark_grasp_eff',
        'in addition , the target treats all areas of dim illumination as difficult terrain as a condition',
        'movement_mode',
      ],
      [
        'spell_ff_dark_grasp_bright',
        'the condition also applies to areas of bright illumination',
        'movement_mode',
      ],
      [
        'spell_ff_only_dmg_shadowed',
        'it can only deal damage to shadowed creatures',
        'modifier_rule',
      ],
      [
        'spell_ff_atk_def_instead',
        "the attack is made against each target's {def1:defense} defense instead of its {def2:defense} defense",
        'modifier_rule',
      ],
      [
        'spell_ff_shadow_puppet_ctrl',
        'if it was already slowed with this effect and your attack result hits its {def1:defense} defense , you also briefly control its movement',
        'movement_mode',
      ],
      ['spell_ff_shadow_puppet_decide', 'you decide where it moves', 'movement_mode'],
      [
        'spell_ff_shadow_puppet_move',
        'on its turn , it must spend a move action to follow the path you defined for it',
        'movement_mode',
      ],
      [
        'spell_ff_shadow_puppet_slow',
        'during this movement , its movement is not reduced by being slowed',
        'movement_mode',
      ],
      [
        'spell_ff_shadow_puppet_cd',
        'after this effect ends , you cannot control its movement again until it finishes a short rest',
        'movement_mode',
      ],
      [
        'spell_ff_shadowform_collapse',
        'you collapse to the ground , taking the appearance and shape of a shadow',
        'natural_weapon_form',
      ],
      [
        'spell_ff_shadowform_num',
        'this has a number of effects , as described below',
        'natural_weapon_form',
      ],
      [
        'spell_ff_shadowform_flat',
        'you are nearly flat , allowing you to pass under doors and through other narrow passages',
        'movement_mode',
      ],
      [
        'spell_ff_shadowform_horiz',
        'your horizontal dimensions are unchanged , and you cannot enter spaces that are more narrow than you can normally fit through',
        'movement_mode',
      ],
      [
        'spell_ff_shadowform_thru',
        'you can freely move through space occupied by other creatures , and other creatures can freely move through your space',
        'movement_mode',
      ],
      [
        'spell_ff_shadowform_hide',
        'while you [are: are] in a space occupied by {art:a|an} shadowed ally , you have concealment , and you can use the hide ability without moving in a way that causes observers to lose sight of you',
        'illusion_or_social',
      ],
      [
        'spell_ff_shadowform_prone',
        'you are always treated as being prone , though your speed is not reduced',
        'movement_mode',
      ],
      [
        'spell_ff_shadowform_unshadow',
        'at the end of your turn , if you are not shadowed , this effect is suppressed and you return to your normal size and shape',
        'natural_weapon_form',
      ],
      [
        'spell_ff_shadowform_imposs',
        'if doing so is impossible , such as if you are in a space too small to contain your body , you gain a vital wound and this effect persists briefly',
        'natural_weapon_form',
      ],
      [
        'spell_ff_shadowform_no_imm',
        'this form offers you no special immunity to damage , as creatures can simply attack the shadow',
        'natural_weapon_form',
      ],
      ['spell_ff_no_immediate', 'the target suffers no immediate effect', 'modifier_rule'],
      [
        'spell_ff_cant_shadowed',
        'after you cast this spell , you briefly cannot be shadowed for any reason',
        'modifier_rule',
      ],
      [
        'spell_ff_shadow_blossom_wrap',
        'when you cast this spell , you wrap yourself in shadow',
        'damage_reduction',
      ],
      [
        'spell_ff_shadows_bite_atk',
        'when you cast or sustain this spell , make an attack vs . {def1:defense} and {def2:defense} against all shadowed enemies in the area',
        'modifier_rule',
      ],
      [
        'spell_ff_shadows_bite_enter',
        'in addition , whenever a shadowed enemy enters the zone on its turn , make a reactive attack vs . {def1:defense} and {def2:defense} against that creature',
        'modifier_rule',
      ],
      [
        'spell_ff_entangle_rem1',
        'this effect is immediately removed if the target takes damage from a acid or fire ability',
        'modifier_rule',
      ],
      [
        'spell_ff_entangle_rem2',
        'in addition , this condition is removed if the target takes damage from a acid or fire ability',
        'modifier_rule',
      ],
      [
        'spell_ff_entangle_might',
        'this condition can be removed if the target makes a difficulty value {dv:int} might check as a move action to break the plants',
        'modifier_rule',
      ],
      [
        'spell_ff_entangle_std_bonus',
        'if the target makes this check as a standard action , it gains a + {n:int} bonus',
        'modifier_rule',
      ],
      ['spell_ff_entangle_dv_inc', 'the dv of the check increases to {dv:int}', 'modifier_rule'],
      ['spell_ff_vine_grow', 'a long , slender vine grows around your body', 'natural_weapon_form'],
      [
        'spell_ff_vine_natural',
        'you can use it as a natural weapon , though it does not require a free hand to use',
        'natural_weapon_form',
      ],
      [
        'spell_ff_vine_stats',
        'the weapon deals {d:dice} bludgeoning damage and has the light and long weapon tags',
        'natural_weapon_form',
      ],
      [
        'spell_ff_vine_dual',
        'each time , you gain an additional vine tentacle , which can allow you to make dual strikes using your vine tentacles',
        'natural_weapon_form',
      ],
      [
        'spell_ff_fire_seeds_make',
        'you transform up to {n:int} unattended acorns or similar seed structures you touch into small bombs',
        'resource_economy',
      ],
      [
        'spell_ff_fire_seeds_throw',
        'as a standard action , you or another creature can throw the seed up to {feet:int} feet',
        'resource_economy',
      ],
      [
        'spell_ff_fire_seeds_det',
        'when thrown individually in this way , the seed detonates , and you make an attack vs . {def1:defense} and {def2:defense} against everything within a {size:areaSize} radius of the impact location',
        'resource_economy',
      ],
      [
        'spell_ff_fire_seeds_other',
        'if the seed is destroyed in any other way , it has no effect',
        'resource_economy',
      ],
      [
        'spell_ff_blight_atk',
        'make an attack vs . {def1:defense} against {n:int} creature or plant within {range:rangeBand} range',
        'modifier_rule',
      ],
      [
        'spell_ff_blight_dies',
        'if the target is a {size:areaSize} or smaller object , it immediately dies',
        'modifier_rule',
      ],
      [
        'spell_ff_shillelagh_stick',
        'choose {n:int} nonmagical , unattended stick of wood you touch',
        'modifier_rule',
      ],
      [
        'spell_ff_shillelagh_trans',
        'you transform the target into a club , quarterstaff , or sap , as you choose',
        'modifier_rule',
      ],
      [
        'spell_ff_shillelagh_size',
        "you cannot change the target's size by more than {n:int} size category",
        'modifier_rule',
      ],
    ] as const
  ).map(([id, tpl, domain]) => dom(id, tpl, domain)),
  ...(
    [
      [
        'spell_ff_acid_rain_choose',
        'when you cast this spell , you choose a location within {range:rangeBand} range',
        'zone',
      ],
      [
        'spell_ff_acid_rain_sky',
        'acid rain appears in the sky over that area , falling down towards it',
        'zone',
      ],
      [
        'spell_ff_suppress_light',
        'bright illumination within [thr: through] {n:int} zone within {range:rangeBand} range is dimmed to be no brighter than dim illumination',
        'zone',
      ],
      ['spell_ff_brilliant_undimmed', 'brilliant illumination is undimmed', 'zone'],
      [
        'spell_ff_choose_radius_max',
        "you can choose this spell's radius , up to a maximum of a {size:areaSize} radius",
        'zone',
      ],
      [
        'spell_ff_block_light_block',
        "any object or effect which blocks light also blocks this spell's effect",
        'zone',
      ],
      [
        'spell_ff_dark_miasma',
        'you create a [spread: spreading] field of dark miasma in a [size:areaSize] zone from you',
        'zone',
      ],
      [
        'spell_ff_shadows_bite_zone',
        'you create a {size:areaSize} radius zone of biting shadows within {range:rangeBand} range',
        'zone',
      ],
      [
        'spell_ff_shadows_dance_fill',
        'at the end of your turn , a field of dancing shadows briefly fills a {size:areaSize} radius zone from you',
        'zone',
      ],
      [
        'spell_ff_shadows_dance_conceal',
        'the shadows do not fully block sight , but they provide concealment',
        'zone',
      ],
      [
        'spell_ff_shadows_dance_gap',
        'there is no time gap between the disappearance of the old field and the appearance of the new field , so you can keep continuous shadow cover by staying in the same place or moving slowly',
        'zone',
      ],
      [
        'spell_ff_undergrowth_atk',
        "after you attack , light undergrowth briefly fills the target's space and all adjacent spaces",
        'undergrowth',
      ],
      [
        'spell_ff_undergrowth_dmg',
        'whenever it takes damage in this way , light undergrowth briefly fills its space and all adjacent spaces',
        'undergrowth',
      ],
      [
        'spell_ff_spikefruit_patch',
        'you create a patch of growing fruit in a {size:areaSize} radius zone within {range:rangeBand} range',
        'zone',
      ],
      [
        'spell_ff_spikefruit_gone',
        'when the fruits explode , the undergrowth disappears',
        'undergrowth',
      ],
      [
        'spell_ff_plant_growth_choose',
        'choose a {size:areaSize} radius zone within {range:rangeBand} range',
        'zone',
      ],
      [
        'spell_ff_plant_growth_mode',
        'in addition , choose whether you want plants within the area to grow or diminish',
        'undergrowth',
      ],
      [
        'spell_ff_plant_growth_light',
        'if you choose for plants to grow , all earth and unworked stone within the area becomes overrun with light undergrowth',
        'undergrowth',
      ],
      [
        'spell_ff_plant_growth_heavy',
        'light undergrowth within the area is increased in density to heavy undergrowth',
        'undergrowth',
      ],
      [
        'spell_ff_plant_growth_dim',
        'if you choose for plants to diminish , all heavy undergrowth in the area is reduced to light undergrowth , and all light undergrowth is removed',
        'undergrowth',
      ],
      [
        'spell_ff_plant_growth_end',
        "when this spell's duration ends , the plants return to their original size",
        'undergrowth',
      ],
      [
        'spell_ff_blight_zone',
        'in addition , you create a {size:areaSize} radius zone around the target that persists briefly',
        'zone',
      ],
      [
        'spell_ff_blight_shrivel',
        'all undergrowth in that area shrivels away into the ground , reemerging when the effect ends',
        'undergrowth',
      ],
      [
        'spell_ff_treeseal_grow',
        'a {size:areaSize} grove of trees grows around the target , briefly trapping it inside the grove',
        'barrier',
      ],
      [
        'spell_ff_treeseal_los',
        'while it is trapped , it does not have line of sight or line of effect to any creature other than itself',
        'barrier',
        true,
      ],
      [
        'spell_ff_treeseal_hp',
        'the grove has hit points equal to {n:int} times your power , all of its defenses are {def:int} , and it is destroyed when its hit points become negative',
        'barrier',
      ],
      [
        'spell_ff_treeseal_destroy',
        'if the grove is destroyed , this effect ends early',
        'barrier',
      ],
      [
        'spell_ff_treeseal_tp',
        'special movement abilities such as teleportation can also remove the target from the trees , ending this effect',
        'barrier',
      ],
      [
        'spell_ff_intense_grass',
        'the area becomes heavy undergrowth instead of light undergrowth . since the grass retreats whenever you move , it does not impede your movement',
        'undergrowth',
      ],
    ] as const
  ).map(([id, tpl, kind, sight]) => zone(id, tpl, kind, sight)),
  ...(
    [
      [
        'spell_ff_poison_by_it_2w',
        '[ifInj: if the target is injured ,] it becomes poisoned by {p1:asp|wyvern|jellyfish|dragon|black} {p2:venom|extract|bile|lotus}',
      ],
      [
        'spell_ff_poison_by_it_3w',
        '[ifInj: if the target is injured ,] it becomes poisoned by {p1:giant|black|blood|purple|tree} {p2:wasp|adder|leech|worm|frog} {p3:venom|coating}',
      ],
      [
        'spell_ff_poison_by_tgt_1w',
        'the target becomes poisoned by {p1:snakeroot|wolfsbane|nightshade|bloodroot}',
      ],
      [
        'spell_ff_poison_by_tgt_2w',
        'the target becomes poisoned by {p1:asp|wyvern|jellyfish|dragon|black} {p2:venom|extract|bile|lotus}',
      ],
      [
        'spell_ff_poison_by_tgt_3w',
        'the target becomes poisoned by {p1:giant|black|blood|purple|tree} {p2:wasp|adder|leech|worm|frog} {p3:venom|coating}',
      ],
      ['spell_ff_poison_makes', 'it makes the target {eff:effect} while the poison lasts'],
      [
        'spell_ff_poison_esc_dmg',
        'the second escalation also deals {d:dice} [d2: + {d2Val:dice}] damage',
      ],
      ['spell_ff_poison_unaff', 'you are unaffected by poisons'],
      [
        'spell_ff_poison_long_rest',
        'all poisons affecting you are removed when you finish a long rest , but they otherwise do not expire on you',
      ],
      [
        'spell_ff_poison_extract',
        'as a standard action , you can extract a liquid poison affecting you , allowing you to coat a weapon or put it into a regular vial',
      ],
      ['spell_ff_poison_no_nonliq', 'you cannot extract non-liquid poisons in this way'],
    ] as const
  ).map(([id, tpl]) => pat(id, tpl, () => ({ kind: 'poison_spec' }))),
  pat('spell_ff_cant_trig_again', "this effect can't trigger again until your next turn", () => ({
    kind: 'sustain_trigger_spec',
    phase: 'start_of_turn',
  })),
  pat('spell_ff_blooded_req', 'you must be blooded to attune to this spell', () => ({
    kind: 'casting_meta',
  })),
  pat(
    'spell_ff_acid_rain_dv',
    'creatures can generally identify what area the rain will fall into with a dv {dv:int} awareness check',
    () => ({ kind: 'hazard_repeat_spec', mode: 'delayed_form' }),
  ),
  pat(
    'spell_ff_acid_rain_fall',
    'at the start of your next turn , the rain falls in your chosen area , and you make a reactive attack vs . {def1:defense} and {def2:defense} against everything in a {size:areaSize} radius of your chosen location',
    () => ({ kind: 'hazard_repeat_spec', mode: 'delayed_form' }),
  ),
  pat(
    'spell_ff_shadow_puppet_brill',
    'if the target enters brilliant illumination , the effect automatically ends',
    () => ({ kind: 'sustain_trigger_spec', phase: 'on_sustain', dismissOnUse: true }),
  ),
  pat(
    'spell_ff_suppress_resume',
    'you can suppress or resume this ability as a free action',
    () => ({ kind: 'sustain_trigger_spec', phase: 'on_sustain' }),
  ),
  pat(
    'spell_ff_shadow_sh_emp',
    'if you are currently shadowed , you are also briefly empowered',
    () => ({ kind: 'self_effect', effect: 'empowered', duration: 'brief' }),
  ),
  pat(
    'spell_ff_shadow_fail_emp',
    'when an attack against you fails in this way , you become briefly empowered',
    () => ({ kind: 'self_effect', effect: 'empowered', duration: 'brief' }),
  ),
  pat(
    'spell_ff_shadowfeed',
    'at the end of your turn , if you are shadowed , you regain {dice:dice} hit points + [half: half] power',
    (m) => ({
      kind: 'heal_clause',
      targetScope: 'self',
      dice: parseDiceToken(strCapture(m, 'dice')),
      powerMultiplier: m.flags.half ? 0.5 : 1,
      self: true,
    }),
  ),
  pat(
    'spell_ff_shadowguide_choose',
    'choose up to {n:int} shadowed allies within {range:rangeBand} range',
    () => ({ kind: 'ally_boon_target', targetScope: 'ally' }),
  ),
  pat(
    'spell_ff_shadowguide_all',
    'all shadowed allies within a {size:areaSize} radius of you are {eff:effect} until your next turn',
    () => ({ kind: 'ally_boon_target', targetScope: 'ally' }),
  ),
  pat(
    'spell_ff_shadow_blossom_tp',
    'during your next turn , you can spend a standard action to teleport to a location within {range:rangeBand} range',
    () => ({ kind: 'spatial_rider', rider: { kind: 'teleport_feet', feet: 0 } }),
  ),
  pat('spell_ff_attune_multi', 'you can attune to this spell multiple times', () => ({
    kind: 'casting_meta',
  })),
  pat(
    'spell_ff_spikefruit_explode',
    'at the start of your next turn , the fruits explode , and you make a reactive attack vs . {def1:defense} against all creatures in the area',
    () => ({ kind: 'hazard_repeat_spec', mode: 'delayed_form' }),
  ),
  pat(
    'spell_ff_shadowform_climb',
    'you gain a slow climb speed , and you can climb without using any hands',
    () => ({ kind: 'unmodeled_domain', domain: 'movement_mode' }),
    { priorityGroup: 'spell_gain_movement_mode', priority: 25 },
  ),
  pat(
    'spell_ff_embedded_dmg',
    "{d:dice} damage + half power immediately , and again at the end of the target's next action",
    (m) => ({
      kind: 'damage_formula',
      formula: { dice: parseDiceToken(strCapture(m, 'd')), powerFactor: 0.5 },
    }),
    { priorityGroup: 'damage_per_power', priority: 12 },
  ),
  pat(
    'spell_ff_treeseal_dmg',
    'the target also takes {d:dice} damage plus {ex:dice} per {per:int} power',
    (m) => ({
      kind: 'damage_formula',
      formula: {
        dice: parseDiceToken(strCapture(m, 'd')),
        powerPerDie: { die: parseDiceToken(strCapture(m, 'ex')), powerPer: intCapture(m, 'per') },
      },
    }),
  ),
  pat(
    'spell_ff_shadow_mantle',
    'while you are shadowed , attacks against you have a {pct:int} % failure chance',
    (m) => ({
      kind: 'damage_reduction_spec',
      missChanceValue: intCapture(m, 'pct') === 50 ? 0.5 : 0.2,
      missChanceScope: 'all_attacks',
      missChanceRequiresShadowed: true,
    }),
  ),
  pat(
    'spell_ff_shadow_cloak',
    'whenever you cast or sustain this spell , attacks against you [allies: and all shadowed allies within a {size:areaSize} radius from you] briefly have a {pct:int} % failure chance',
    (m) => ({
      kind: 'damage_reduction_spec',
      targetScope: m.flags.allies ? 'self_and_allies' : 'self',
      missChanceValue: intCapture(m, 'pct') === 50 ? 0.5 : 0.2,
      missChanceScope: 'all_attacks',
      missChanceRequiresShadowed: true,
    }),
  ),
  pat('spell_ff_thorns_cover_you', 'you are briefly covered in thorns', () => ({
    kind: 'clause_annotation',
    tag: 'choose_target_note',
  })),
  pat('spell_ff_thorns_cover_tgt', 'the target is briefly covered in thorns', () => ({
    kind: 'clause_annotation',
    tag: 'choose_target_note',
  })),
  pat('spell_ff_thorns_grant', 'the thorns grant {obj:you|it} cover from all attacks', () => ({
    kind: 'damage_reduction_spec',
    grantCover: true,
  })),
  pat(
    'spell_ff_thorns_react_it',
    'in addition , whenever a creature makes a melee attack against it using a free hand or non-long weapon , make a reactive attack vs . {def1:defense} against the attacking creature',
    (m) => ({
      kind: 'damage_reduction_spec',
      reactiveAttack: { defenses: [toRiseDefense(strCapture(m, 'def1'))] },
    }),
  ),
  pat(
    'spell_ff_mass_vineward',
    'you and all allies within a {size:areaSize} radius from you are briefly {eff:effect}',
    (m) => ({
      kind: 'ally_boon_target',
      targetScope: 'self_and_allies',
      effects: [effectCapture(m, 'eff')],
      duration: 'brief',
    }),
  ),
  pat(
    'spell_ff_shared_thorns_choose',
    'choose {n:int} creature from among yourself and your allies within {range:rangeBand} range',
    () => ({ kind: 'ally_boon_target', targetScope: 'self_and_allies' }),
  ),
];
