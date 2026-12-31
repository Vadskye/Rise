/**
 * Repeating hazard attacks, next-turn repeats, escalation damage, delayed
 * formations (dust devil / tornado), and poison progression patterns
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

const OPEN_SPACE_FEET: Readonly<Record<string, number>> = {
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
};

function toOpenSpaceFeet(word: string): number {
  const mapped = OPEN_SPACE_FEET[word];
  if (mapped === undefined) {
    throw new Error(`Unknown open-space height keyword: "${word}".`);
  }
  return mapped;
}

const DOMAIN_CLAUSES: Readonly<
  Partial<Record<SpellUnmodeledDomainKind, Readonly<Record<string, string>>>>
> = {
  modifier_rule: {
    spell_hp_range_scales_retaliation:
      "any effect which increases this spell's range increases the range of this retaliation by the same amount",
    spell_hp_cannot_speak_no_hands: 'you cannot speak and you have no free hands',
    spell_hp_no_std_except_sustain:
      'you are unable to take any standard actions other than sustaining this effect',
    spell_hp_no_breathe_no_effect:
      'if the target does not need to breathe air , this attack has no effect',
    spell_hp_unable_breathe_effort:
      'as a condition , the target is unable to breathe without effort',
    spell_hp_breathe_check_std:
      'it can only breathe if it makes a dv {dv:int} might check as a standard action',
    spell_hp_bubble_surrounds_brief: 'the target is briefly surrounded by a bubble of water',
    spell_hp_bubble_surrounds_cond:
      'if the target is injured , it is surrounded by a bubble of water as a condition',
    spell_hp_surround_self_bubble: 'you surround yourself in a bubble of water',
    spell_hp_liquify_condition: "the target's body starts to liquify as a condition",
    spell_hp_unable_breathe_air:
      '[losesHp: if the target loses hit points ,] it becomes unable to breathe air as a condition',
    spell_hp_unable_breathe_air_target:
      '[losesHp: if the target loses hit points ,] the target becomes unable to breathe air as a condition',
    spell_hp_remove_breathe_check:
      'it can remove this condition by making a difficulty value {dv:int} {attr:constitution|endurance} check as a standard action',
    spell_hp_phasing_strike_obstacle:
      "whenever you make a strike , your weapon or projectile can pass through a single physical obstacle up to {thick:int} foot thick on its way to the strike's target",
    spell_hp_phasing_ignore_cover:
      'this can allow your attacks to ignore cover , or even attack through solid walls',
    spell_hp_phasing_not_armor:
      'it does not allow you to ignore armor , shields , or similar items carried or worn by the targets of your attacks',
    spell_hp_phasing_spells_loe:
      'when determining whether you have line of effect to a particular location with spells , you can ignore a single physical obstacle up to {thick:int} foot thick',
    spell_hp_phasing_spells_walls:
      'this can allow you to cast spells through solid walls , though it does not grant you the ability to see through the wall',
    spell_hp_interdiction_divides:
      'if the target is injured , an interdiction briefly divides it from everything outside itself',
    spell_hp_interdiction_no_loe:
      'no ability can have line of effect to or from it , even abilities that can pass through solid objects',
    spell_hp_immune_interdiction_sr:
      'after the interdiction ends , the target becomes immune to this effect until it finishes a short rest',
    spell_hp_immune_effect_sr:
      'after this effect ends , the target becomes immune to this {obj:effect|spell} until it finishes a short rest',
    spell_hp_next_turn_two_strikes:
      'during your next turn , you can spend a standard action to make {count:int} mundane melee strikes',
    spell_hp_remain_unaware:
      'if the target was partially unaware or unaware of you before your movement , they remain so until after your strike',
    spell_hp_slowly_freezing_cond: 'the target slowly begins freezing as a condition',
    spell_hp_next_turn_slowed:
      'at the end of your next turn , the target becomes slowed while the condition lasts',
    spell_hp_chain_extra_distance:
      'whenever you use an ability that chains , you can enhance it to travel an extra {ft1:thirty|30} feet between each chain instead of an extra {ft2:int} feet',
    spell_hp_lightning_rod_acc:
      'you gain a + {bonus:int} accuracy bonus with this attack against each target that is at least {sz:int} size category larger than all other creatures and objects within {ft:int} feet of it',
    spell_hp_lightning_rod_cond: 'the target becomes a lightning rod as a condition',
    spell_hp_chain_travel_extra:
      'abilities which chain can travel an extra {ft:int} feet to affect it',
    spell_hp_short_circuit_attack:
      'make an attack vs . {def1:defense} against {count:int} metallic creature within {range:rangeBand} range',
    spell_hp_ball_lightning_cooldown:
      "after you use either of these abilities , you briefly can't use either ability again",
    spell_hp_electrocute_vital_death:
      'if takes a vital wound from this damage that leaves it unconscious , it immediately dies',
    spell_hp_charged_blade_extra:
      'if you do , the strike deals {dice:dice} extra damage and gains the electricity tag',
    spell_hp_demotivate_penalty:
      'the target takes a - {pen:int} penalty to {def:defense} defense as a condition',
    spell_hp_demotivate_stacks:
      'unlike normal conditions , this effect stacks with itself if applied multiple times , up to a maximum of - {max:int}',
    spell_hp_penalty_increases: 'the penalty increases to - {pen:int}',
    spell_hp_agony_cond:
      'as a condition , the target feels excruciating pain from even minor injuries',
    spell_hp_restore_bravado_bonus:
      'in addition , it briefly gains a + {bonus:int} bonus to its {def:defense} defense',
    spell_hp_bolt_wasted: 'otherwise , the bolt disappears and this spell is wasted',
    spell_hp_instant_arrow_rank:
      "however , the item's rank cannot exceed half your spellcasting rank with this spell ( minimum {min:int} )",
    spell_hp_daggerswarm_throw:
      'as a minor action , you can throw {count:int} dagger at a creature or object within {range:rangeBand} range',
    spell_hp_daggerswarm_attack:
      'when you do , make an attack vs . {def1:defense} against that target with a + {bonus:int} accuracy bonus',
    spell_hp_strike_targets_cone:
      'the strike targets all enemies in a {size:areaSize} cone from you',
    spell_hp_shrapnel_throw:
      'as a standard action , you can throw the sphere to make an attack vs . {def1:defense} and {def2:defense} against everything within a {size:areaSize} radius in {range:rangeBand} range',
    spell_hp_spray_cone_dual:
      'make an attack vs . {def1:defense} and {def2:defense} against each {target:creature|enemy} within a {size:areaSize} cone from you',
    spell_hp_miss_chance_order:
      'like other miss chances , this miss chance is rolled before determining whether the attack beats your defenses',
    spell_hp_faerie_fire_stealth:
      'this gives it a - {pen:int} penalty to the stealth skill , and it gains no benefit from concealment or being invisible',
    spell_hp_faerie_fire_other_miss:
      'other miss chances , such as the miss chance from attacking it while dazzled , are unaffected',
    spell_hp_also_dazzled_cond: 'the target is also dazzled as a condition',
  },
  movement_mode: {
    spell_hp_mistform_shift: 'you shapeshift into a dense cloud of mist',
    spell_hp_floating_legless: 'this makes you floating and legless',
    spell_hp_surfing_move_line:
      'move in a straight line , reducing your available movement as normal',
    spell_hp_surfing_end_attack:
      'at the end of your movement , if you travelled at least {ft:int} feet using your walk speed or swim speed , make an attack vs . {def1:defense} against something you touch',
    spell_hp_aqueous_form_shift:
      'you transform your body and equipment into water , allowing you to compress your body or contort yourself into odd shapes',
    spell_hp_ignore_difficult_terrain:
      'you ignore difficult terrain from all sources except for creature abilities',
    spell_hp_walk_becomes_slow: 'if you have a walk speed , it becomes slow',
    spell_hp_liquify_puddle:
      'while it is injured , its lower body shapeshifts into a puddle of water',
    spell_hp_liquify_slosh:
      'it can still slosh across the ground , but at half speed , as normal for being prone',
    spell_hp_dest_adjacent_target: 'your destination must be adjacent to the target',
    spell_hp_thunderdash_aoe:
      'in addition , make an attack vs . {def1:defense} against everything in a {size:areaSize} radius around your starting location and destination',
    spell_hp_charged_dash_release:
      'when you stop sustaining this spell , you make an attack vs . {def1:defense} against everything in the path it took that turn , and you teleport to its final location',
    spell_hp_lightbeam_dash_line:
      'in addition , make an attack vs . {def1:defense} against everything in a {width:int} ft . wide line between your starting location and your ending location',
  },
  non_combat_utility: {
    spell_hp_target_water_boon: 'the target is briefly {verb:healed|purified} by water',
    spell_hp_drink_water_restore:
      'during this effect , the target can draw restorative power from water by drinking at least {oz:int} ounce of clean water as a standard action',
    spell_hp_drink_water_cleanse:
      'during this effect , the target can cleanse itself by drinking at least {oz:int} ounce of clean water as a standard action',
    spell_hp_bubble_head_out:
      'it can spend a standard action to force its head out of the bubble to breathe',
    spell_hp_bubble_poke_head_move:
      'the water blocks you from breathing air , but you can poke your head out of the bubble to take a breath as a move action',
    spell_hp_glowing_power:
      'when you cast this spell , you begin visibly glowing with power , creating bright illumination in a {size:areaSize} radius',
    spell_hp_glowing_divine:
      'when you cast this spell , you begin visibly glowing with divine power',
    spell_hp_time_twists_around_you:
      'when you cast this spell , time begins to visibly twist and warp around you',
    spell_hp_blur_of_motion_flavor:
      "from an observer's perspective , the movement and the strike happen simultaneously in a blur of motion",
    spell_hp_thunderdash_sound:
      'both your departure and arrival with this spell sound like a clap of thunder',
    spell_hp_instant_arrow_create: 'you create an arrow in a bow that you are holding',
    spell_hp_instant_arrow_ammo:
      'you can create mundane special ammunition of any type that you are proficient with',
    spell_hp_item_disappears_eot:
      'the {item:arrow|weapon} persists until the end of your turn , at which point it disappears',
    spell_hp_daggerswarm_respawn:
      'the dagger disappears after the attack and another dagger appears in the swarm',
    spell_hp_instant_weapon_create:
      'you create an ordinary nonmagical weapon that you are proficient with your hand or hands',
    spell_hp_shrapnel_create:
      'when you cast this spell , you create an explosive sphere in your hand that lasts briefly',
    spell_hp_shrapnel_disappear: 'if you do not throw the sphere , it disappears with no effect',
  },
  damage_reduction: {
    spell_hp_vuln_ends_on_dmg: 'this vulnerability ends if it takes damage from a fire attack',
  },
  resource_economy: {
    spell_hp_drink_regain_hp_stamina:
      'when it does , it regains {dice:dice} hit points and spends {stamina:int} stamina',
    spell_hp_sprint_no_stamina:
      'when you use the sprint ability , you can choose not to spend stamina',
  },
  dispel_suppress: {
    spell_hp_drink_remove_condition: 'when it does , it removes {count:int} condition affecting it',
  },
  summon_companion: {
    spell_hp_ball_lightning_create:
      'you create a {size:areaSize} ball of lightning in {count:int} space within {range:rangeBand} range',
    spell_hp_ball_lightning_no_block:
      'the ball of lightning does not occupy space or block movement , and can move through creatures ( but not solid objects ) freely',
    spell_hp_ball_lightning_move:
      'you can move the ball up to {ft:int} feet in any direction , even vertically , as a minor action',
    spell_hp_ball_lightning_recreate:
      'you can also dismiss it or recreate it in anywhere within {range:rangeBand} range as a minor action',
    spell_hp_charged_dash_dup:
      'you create a short-lived duplicate of yourself made of electricity in a space adjacent to you',
    spell_hp_move_duplicate_speed:
      'as a move action , you can move the duplicate up to your speed as long as you can see it',
    spell_hp_dup_move_through_creatures:
      'it can move freely through spaces occupied by creatures , but it cannot pass through solid objects',
    spell_hp_daggerswarm_create:
      'when you cast this spell , a small swarm of daggers appears floating over your head',
  },
  illusion_or_social: {
    spell_hp_repeat_action:
      'during its next turn , the target must repeat the same standard action that it took during its most recent turn if possible',
    spell_hp_repeat_decisions:
      'it can choose different targets or otherwise make different decisions about its action , but the action must be the same',
    spell_hp_repeat_other_actions: 'this does not affect its other actions , such as movement',
    spell_hp_repeat_unable_normal:
      'if it is unable to take the same standard action , it can act normally',
    spell_hp_repeat_example:
      'for example , if the target used the recover ability during its most recent turn , its actions would not be restricted during its next turn',
    spell_hp_repeat_immune:
      'after the target repeats or fails to repeat its action in this way , it becomes immune to this effect until it finishes a short rest',
    spell_hp_repeat_unable_none:
      'if the target is unable to use the same standard action , it cannot use a standard action at all',
    spell_hp_curated_threat_choose:
      'when you cast this spell , you choose to appear either powerful or weak',
    spell_hp_curated_threat_cond:
      "as a condition , the target's assessment of the threat you pose matches your intention",
    spell_hp_curated_threat_powerful:
      'if you chose to appear powerful , they consider you to be their most powerful currently present foe',
    spell_hp_curated_threat_weak:
      'likewise , if you chose to appear weak , they consider you to be their weakest currently present foe',
    spell_hp_curated_threat_relative:
      'this effect only changes how the target perceives you relative to its other enemies , and does not correlate to a specific level of power',
    spell_hp_curated_threat_prioritize:
      "depending on the creature's personality and intentions , this may cause them to prioritize you as a target or avoid you",
    spell_hp_taunt_goaded: 'if it injured , it is also goaded by you as a condition',
    spell_hp_sleep_cond: 'the target feels sleepy as a condition',
    spell_hp_sleep_convenient:
      'if it can find a convenient opportunity to go to sleep , it will do so',
    spell_hp_selfstrike_no_other:
      'it cannot target any other creatures with the strike , even if it has a sweeping weapon or similar abilities',
    spell_hp_selfstrike_effective:
      'the target uses whatever type of strike it believes will be most effective , as if it was attacking an enemy',
    spell_hp_selfstrike_immune:
      'after it makes this attack against itself , it becomes immune to this effect until it finishes a short rest',
    spell_hp_demotivate_attack:
      'make an attack vs . {def1:defense} with a + {bonus:int} bonus against up to {count:int} creatures within {range:rangeBand} range',
    spell_hp_solipsism_deluded: 'if the target is injured , it becomes deluded as a condition',
    spell_hp_solipsism_hazards:
      'it still avoids obvious environmental hazards , such as cliff edges or fires',
    spell_hp_friend_to_foe_cond:
      'if the target is injured , it briefly sees all creatures as its enemies',
    spell_hp_friend_to_foe_attack:
      'it is compelled to attack the creature closest to it , choosing randomly between equally close creatures',
    spell_hp_speak_truth_unable: 'the target is unable to say things it knows to be untrue',
    spell_hp_speak_truth_silent: 'it can still remain silent , say misleading truths , and so on',
    spell_hp_effect_becomes_subtle: 'the effect becomes subtle on the target',
    spell_hp_mirrorswarm_burst:
      'when you do , a burst of illusory duplicates appear from your body , each appearing to performing a different action',
    spell_hp_mirror_image_appear:
      '{count:int} illusory duplicates appear around you that mirror your every move',
    spell_hp_mirror_image_shift:
      'the duplicates shift chaotically in your space , making it difficult to hit you',
    spell_hp_miss_destroys_image:
      'when an attack misses in this way , it affects an image , destroying it',
    spell_hp_last_image_no_benefit:
      'when the last image is destroyed , this ability provides no further benefit',
    spell_hp_illusory_twin_create:
      'you create an illusory duplicate of yourself overlayed on your body',
    spell_hp_illusory_twin_move:
      'whenever you move using your speed , you may also move the illusory duplicate the same distance in any direction',
    spell_hp_illusory_twin_dv:
      'if the duplicate was sharing a space with you before this movement , onlookers must make a dv {dv:int} awareness check to identify which is the real you and which is the duplicate',
    spell_hp_illusory_twin_defenses: "all of your duplicate's defenses are {val:int}",
    spell_hp_illusory_twin_props:
      'it has all of the same properties as you do when considering whether it is a valid target for attacks',
    spell_hp_illusory_twin_living_ex:
      'for example , if you are living , your duplicate can also be affected by life abilities',
    spell_hp_illusory_twin_hit_destroy: 'when it is hit by a targeted attack , it is destroyed',
    spell_hp_invis_ends_attack: 'this invisibility ends if you attack or take damage',
    spell_hp_invis_reapply:
      'if you spend {min:int} minute without attacking or taking damage , this invisibility is reapplied',
    spell_hp_faerie_fire_outline:
      'the target becomes surrounded by glowing lights that highlight its outline as a condition',
    spell_hp_treats_you_invisible: 'the target also briefly treats you as being invisible',
  },
};

const DOMAIN_PATTERNS: readonly PatternDef<ParsedClauseItem>[] = Object.entries(
  DOMAIN_CLAUSES,
).flatMap(([domain, entries]) =>
  Object.entries(entries ?? {}).map(([id, template]) =>
    pat(id, template, () => ({
      kind: 'unmodeled_domain',
      domain: domain as SpellUnmodeledDomainKind,
    })),
  ),
);

/** Repeating hazard, delayed formation, and poison progression pattern definitions. */
export const SPELL_HAZARD_POISON_PATTERNS: readonly PatternDef<ParsedClauseItem>[] = [
  // --- Hazard pool creation (`Acid Pool`) ---
  pat(
    'hazard_create_acid_pool',
    'you create a pool of acid in a {size:areaSize} radius cylinder-shaped zone within {range:rangeBand} range',
    () => ({
      kind: 'zone_barrier_spec',
      barrierKind: 'zone',
    }),
  ),

  // --- Repeating area attacks on cast and subsequent actions ---
  pat(
    'hazard_subsequent_actions_attack_everything',
    '[onCast: when you cast this spell , and] during each of your subsequent actions , make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against everything in the area',
    () => ({
      kind: 'hazard_repeat_spec',
      mode: 'cast_and_subsequent_actions',
    }),
    { priorityGroup: 'hazard_subsequent_attack', priority: 10 },
  ),
  pat(
    'hazard_subsequent_actions_attack_all_enemies',
    '[onCast: when you cast this spell , and] during each of your subsequent actions , make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against all enemies in the area',
    () => ({
      kind: 'hazard_repeat_spec',
      mode: 'cast_and_subsequent_actions',
    }),
    { priorityGroup: 'hazard_subsequent_attack', priority: 10 },
  ),
  pat(
    'hazard_subsequent_actions_attack_sharing_space',
    '[onCast: when you cast this spell , and] during each of your subsequent actions , make an attack vs . {def1:defense} [hasDef2: and {def2:defense}] against any creature sharing space with it',
    () => ({
      kind: 'hazard_repeat_spec',
      mode: 'cast_and_subsequent_actions',
    }),
    { priorityGroup: 'hazard_subsequent_attack', priority: 10 },
  ),
  pat(
    'hazard_subsequent_actions_damage_per_power',
    'during each of your subsequent actions , it takes {dice:dice} damage plus {perDie:dice} per {perPower:int} power as the earth grinds it into paste',
    (m) => ({
      kind: 'hazard_repeat_spec',
      mode: 'cast_and_subsequent_actions',
      repeatFormula: {
        dice: parseDiceToken(strCapture(m, 'dice')),
        powerPerDie: {
          die: parseDiceToken(strCapture(m, 'perDie')),
          powerPer: intCapture(m, 'perPower'),
        },
      },
    }),
  ),
  pat(
    'hazard_immediate_and_subsequent_damage_half_power',
    'it takes {dice:dice} damage + half power immediately and during each of your subsequent actions',
    (m) => ({
      kind: 'hazard_repeat_spec',
      mode: 'cast_and_subsequent_actions',
      repeatFormula: {
        dice: parseDiceToken(strCapture(m, 'dice')),
        powerFactor: 0.5,
      },
    }),
  ),

  // --- Next-turn repeats ---
  pat(
    'hazard_repeat_next_turn_same_area',
    'at the {timing:start|end} of your next turn , this effect repeats in the same area',
    () => ({
      kind: 'hazard_repeat_spec',
      mode: 'next_turn_repeat',
    }),
  ),
  pat(
    'hazard_repeat_next_turn_ice_crystal',
    'if you spent an ice crystal , this effect repeats in the same area at the {timing:start|end} of your next turn',
    () => ({
      kind: 'hazard_repeat_spec',
      mode: 'next_turn_repeat',
    }),
  ),

  // --- Escalation damage (Toxicology / poison spells) ---
  pat(
    'hazard_deals_composite_damage_each_escalation',
    'it deals {dice:dice} + {extraDice:dice} damage immediately and with each escalation',
    (m) => ({
      kind: 'hazard_repeat_spec',
      mode: 'each_escalation',
      repeatFormula: {
        dice: parseDiceToken(strCapture(m, 'dice')),
        extraDice: parseDiceToken(strCapture(m, 'extraDice')),
      },
    }),
    { priorityGroup: 'hazard_escalation_damage', priority: 10 },
  ),
  pat(
    'hazard_deals_damage_each_escalation',
    'it deals {dice:dice} damage immediately and with each escalation',
    (m) => ({
      kind: 'hazard_repeat_spec',
      mode: 'each_escalation',
      repeatFormula: {
        dice: parseDiceToken(strCapture(m, 'dice')),
      },
    }),
    { priorityGroup: 'hazard_escalation_damage', priority: 5 },
  ),

  // --- Delayed formations (`Call Dust Devil`, `Call Tornado`) ---
  pat(
    'hazard_delayed_form_choose_radius',
    'when you cast this spell , you choose a {size:areaSize} radius within {range:rangeBand} range',
    () => ({
      kind: 'hazard_repeat_spec',
      mode: 'delayed_form',
    }),
  ),
  pat('hazard_delayed_form_dust_devil_begins', 'a dust devil begins forming in that area', () => ({
    kind: 'hazard_repeat_spec',
    mode: 'delayed_form',
  })),
  pat('hazard_delayed_form_tornado_begins', 'a tornado begins forming in that area', () => ({
    kind: 'hazard_repeat_spec',
    mode: 'delayed_form',
  })),
  pat(
    'hazard_delayed_form_dust_devil_awareness_dv',
    'creatures can generally identify what area the dust devil will form in with a dv {dv:int} awareness check',
    (m) => ({
      kind: 'hazard_repeat_spec',
      mode: 'delayed_form',
      awarenessDv: intCapture(m, 'dv'),
    }),
  ),
  pat(
    'hazard_delayed_form_tornado_awareness_dv',
    'creatures can generally identify what area the tornado will form in with a dv {dv:int} awareness check',
    (m) => ({
      kind: 'hazard_repeat_spec',
      mode: 'delayed_form',
      awarenessDv: intCapture(m, 'dv'),
    }),
  ),
  pat(
    'hazard_delayed_form_dust_devil_reactive_attack',
    'at the start of your next turn , the dust devil forms in your chosen area , and you make a reactive attack vs . {def1:defense} [hasDef2: and {def2:defense}] against everything in the area',
    () => ({
      kind: 'hazard_repeat_spec',
      mode: 'delayed_form',
    }),
  ),
  pat(
    'hazard_delayed_form_tornado_reactive_attack',
    'at the start of your next turn , the tornado forms in your chosen area , and you make a reactive attack vs . {def1:defense} [hasDef2: and {def2:defense}] against everything in the area',
    () => ({
      kind: 'hazard_repeat_spec',
      mode: 'delayed_form',
    }),
  ),
  pat(
    'hazard_delayed_form_open_space_required',
    'if there is not at least {height:thirty|forty|fifty|sixty} feet of open space above your chosen area , this spell fails with no effect',
    (m) => ({
      kind: 'hazard_repeat_spec',
      mode: 'delayed_form',
      openSpaceRequiredFt: toOpenSpaceFeet(strCapture(m, 'height')),
    }),
  ),

  // --- Poison accuracy, prerequisites, stage progression & success removal ---
  pat(
    'poison_accuracy_from_spell',
    "the poison's accuracy is equal to your accuracy with this spell",
    () => ({
      kind: 'poison_spec',
      accuracyFromSpell: true,
    }),
  ),
  pat(
    'poison_requires_already_poisoned',
    'if the target is not currently poisoned , this ability has no effect',
    () => ({
      kind: 'poison_spec',
      requiresAlreadyPoisoned: true,
    }),
  ),
  pat('poison_choose_affecting_target', 'choose a poison affecting the target', () => ({
    kind: 'poison_spec',
    requiresAlreadyPoisoned: true,
  })),
  pat(
    'poison_progresses_by_n_stages',
    'the poison immediately progresses by {stages:int} {unit:stage|stages} against the target [hasNote: , which can have varying effects depending on the poison]',
    (m) => ({
      kind: 'poison_spec',
      progressStages: intCapture(m, 'stages'),
    }),
  ),
  pat('poison_progresses_additional_stage', 'the poison progresses by an additional stage', () => ({
    kind: 'poison_spec',
    progressStages: 1,
  })),
  pat(
    'poison_removes_n_successes',
    'in addition , the target removes {count:int} of its successes to remove the poison , if any',
    (m) => ({
      kind: 'poison_spec',
      removeSuccesses: intCapture(m, 'count'),
    }),
  ),

  // --- Additional structured spell clauses (liquify, storm, lightning, artillery, arrows, sustain) ---
  pat(
    'spell_hp_liquify_subsequent_dmg',
    'during each of your subsequent turns , if it is immersed in liquid or not grounded , it takes {dice:dice} damage + power as its body melts away',
    (m) => ({
      kind: 'hazard_repeat_spec',
      mode: 'cast_and_subsequent_actions',
      repeatFormula: { dice: parseDiceToken(strCapture(m, 'dice')), powerFactor: 1 },
    }),
  ),
  pat(
    'spell_hp_item_unattended',
    'the item must not be attended by any creature other than you',
    () => ({ kind: 'casting_meta', environmentalPrereq: 'unattended_item' }),
  ),
  pat('spell_hp_cost_grounded', 'cost : you must be grounded to cast this spell', () => ({
    kind: 'casting_meta',
    environmentalPrereq: 'grounded',
  })),
  pat(
    'spell_hp_water_in_container',
    'the water can be in a container you carry , as long as you are touching the container',
    () => ({ kind: 'casting_meta', environmentalPrereq: 'water_container' }),
  ),
  pat(
    'spell_hp_wave_cone_attack',
    'make an attack vs . {def1:defense} against each enemy in a {size:areaSize} cone',
    () => ({ kind: 'hazard_repeat_spec', mode: 'next_turn_repeat' }),
  ),
  pat(
    'spell_hp_creeping_frost_line',
    'at the start of your next turn , make an attack vs . {def1:defense} against everything in a {size:areaSize} , {width:int} ft . wide line that continues straight from the end of the previous line',
    () => ({ kind: 'hazard_repeat_spec', mode: 'next_turn_repeat' }),
  ),
  pat(
    'spell_hp_call_lightning_action',
    'for the duration of this spell , you can call lightning as a standard action',
    () => ({ kind: 'sustain_trigger_spec', phase: 'on_sustain' }),
  ),
  pat(
    'spell_hp_call_lightning_attack',
    'when you do , make an attack vs . {def1:defense} against everything within a {size:areaSize} , {width:int} ft . wide vertical line within {range:rangeBand} range',
    () => ({ kind: 'hazard_repeat_spec', mode: 'cast_and_subsequent_actions' }),
  ),
  pat(
    'spell_hp_call_lightning_storm_dmg',
    'if you are outside in a storm with visible lightning , {dice:dice} damage plus {perDie:dice} per {perPow:int} power',
    (m) => ({
      kind: 'damage_formula',
      formula: {
        dice: parseDiceToken(strCapture(m, 'dice')),
        powerPerDie: {
          die: parseDiceToken(strCapture(m, 'perDie')),
          powerPer: intCapture(m, 'perPow'),
        },
      },
    }),
  ),
  pat('spell_hp_otherwise_dice_plus_power', 'otherwise , {dice:dice} damage + power', (m) => ({
    kind: 'damage_formula',
    formula: { dice: parseDiceToken(strCapture(m, 'dice')), powerFactor: 1 },
  })),
  pat(
    'spell_hp_ball_lightning_eot_attack',
    "at the end of each of your turns , make an attack vs . {def1:defense} and {def2:defense} against everything in the ball's space",
    () => ({ kind: 'hazard_repeat_spec', mode: 'cast_and_subsequent_actions' }),
  ),
  pat(
    'spell_hp_ball_lightning_dismiss_range',
    'then , if it is not within {range:rangeBand} range of you , it disappears',
    () => ({ kind: 'sustain_trigger_spec', phase: 'end_of_turn', dismissOutOfRange: true }),
  ),
  pat('spell_hp_lasts_while_sustain', 'it lasts as long as you sustain this spell', () => ({
    kind: 'sustain_trigger_spec',
    phase: 'on_sustain',
  })),
  pat(
    'spell_hp_mystic_artillery',
    'at the start of your next turn , if that target is still within {range:rangeBand} range , make a reactive attack vs . {def1:defense} with a - {pen:int} accuracy penalty against it',
    () => ({ kind: 'hazard_repeat_spec', mode: 'next_turn_repeat' }),
  ),
  pat(
    'spell_hp_executioner_axe',
    'at the end of your next turn , make a reactive attack vs . {def1:defense} with the axe against up to {count:int} targets adjacent to you',
    () => ({ kind: 'hazard_repeat_spec', mode: 'next_turn_repeat' }),
  ),
  pat(
    'spell_hp_los_loe_top_bottom',
    'you must have line of sight and line of effect to both the top and bottom of the area',
    () => ({ kind: 'casting_meta', environmentalPrereq: 'los_top_bottom' }),
  ),
  pat('spell_hp_rain_arrows_appears', 'a rain of arrows appears at the top of the area', () => ({
    kind: 'hazard_repeat_spec',
    mode: 'delayed_form',
  })),
  pat(
    'spell_hp_rain_arrows_awareness',
    'creatures can generally identify what area the arrows will fall into with a dv {dv:int} awareness check',
    (m) => ({ kind: 'hazard_repeat_spec', mode: 'delayed_form', awarenessDv: intCapture(m, 'dv') }),
  ),
  pat(
    'spell_hp_rain_arrows_fall',
    'at the start of your next turn , the arrows fall through the area , and you make a reactive attack vs . {def1:defense} against everything in the area',
    () => ({ kind: 'hazard_repeat_spec', mode: 'delayed_form' }),
  ),
  pat(
    'spell_hp_solar_flare_reactive',
    'at the start of your next turn , make a reactive attack vs . {def1:defense} and {def2:defense} against all enemies within that area , and brilliant illumination briefly fills a {radius:int} foot radius around that area',
    () => ({ kind: 'hazard_repeat_spec', mode: 'next_turn_repeat' }),
  ),
  pat('spell_hp_activate_minor_action', 'you can activate this spell as a minor action', () => ({
    kind: 'sustain_trigger_spec',
    phase: 'on_sustain',
  })),
  pat(
    'spell_hp_activate_twice_dismiss',
    'you can activate this spell twice before it is dismissed',
    () => ({ kind: 'sustain_trigger_spec', phase: 'on_sustain', dismissOnUse: true }),
  ),
  pat(
    'spell_hp_illusory_twin_eot_range',
    'at the end of your turn , if the duplicate is outside of {range:rangeBand} range from you , it is destroyed',
    () => ({ kind: 'sustain_trigger_spec', phase: 'end_of_turn', dismissOutOfRange: true }),
  ),
  pat(
    'spell_hp_dismiss_when_dup_destroyed',
    'this ability is dismissed when your duplicate is destroyed',
    () => ({ kind: 'sustain_trigger_spec', phase: 'end_of_turn', dismissOnUse: true }),
  ),

  pat(
    'spell_hp_protective_bubble_buff',
    'the bubble makes you resistant to fire and grants you cover against all attacks',
    () => ({
      kind: 'damage_reduction_spec',
      grantCover: true,
      taggedEffects: [{ effectId: 'resistant', targetTag: 'fire' }],
    }),
  ),
  pat(
    'spell_hp_attack_failure_chance',
    '[lead: this causes] all attacks against you to have a {pct:int} % failure chance',
    (m) => ({
      kind: 'damage_reduction_spec',
      missChanceValue: intCapture(m, 'pct') === 50 ? 0.5 : 0.2,
      missChanceScope: 'all_attacks',
    }),
  ),
  pat(
    'spell_hp_targeted_miss_chance',
    'all targeted attacks against you [briefly: briefly] have a {pct:int} % miss chance',
    (m) => ({
      kind: 'damage_reduction_spec',
      missChanceValue: intCapture(m, 'pct') === 50 ? 0.5 : 0.2,
      missChanceScope: 'targeted_attacks',
      missChanceBypassedByVisualImmunity: true,
    }),
  ),
  ...DOMAIN_PATTERNS,
];
