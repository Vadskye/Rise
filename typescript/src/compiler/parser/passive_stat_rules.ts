/**
 * Pure static stat, defense, armor-expertise, and archetype-local passive rule
 * parsers (Layer 3). Wave 4a can extend `classifyArchetypePassive` with
 * archetype-only choice/non-combat table entries without editing
 * `passive_classifiers.ts` or `passive_parser.ts`.
 * Zero imports from `src/combat/`, `src/builds/`, `classes/archetypes`, or Node I/O.
 */

import type { CompilerDerivedStatKey, PassiveModPayload, RollRuleKind } from '@src/compiler/ast';
import type { RiseAttribute } from '@src/core_mechanics/attributes';

const ATTRIBUTE_NAMES: Readonly<Record<string, RiseAttribute>> = {
  strength: 'strength',
  dexterity: 'dexterity',
  constitution: 'constitution',
  intelligence: 'intelligence',
  perception: 'perception',
  willpower: 'willpower',
};

const DEFENSE_STAT_NAMES: Readonly<Record<string, CompilerDerivedStatKey>> = {
  armor: 'armor_defense',
  brawn: 'brawn',
  fortitude: 'fortitude',
  reflex: 'reflex',
  mental: 'mental',
};

const DERIVED_STAT_NAMES: Readonly<Record<string, CompilerDerivedStatKey>> = {
  'hit points': 'hit_points_max',
  'maximum hit points': 'hit_points_max',
  'injury point': 'injury_point',
  'maximum stamina': 'maximum_stamina',
  'attunement points': 'attunement_points',
  'brawling accuracy': 'brawling_accuracy',
  'accuracy with strikes': 'accuracy_with_strikes',
  accuracy: 'accuracy',
  'mundane power': 'mundane_power',
  'magical power': 'magical_power',
  speed: 'speed',
  'vital rolls': 'vital_rolls',
  durability: 'durability',
  initiative: 'initiative',
};

const CHOICE_ITEM_LIST_RE = /\\beginraggeditemize([\s\S]*?)\\endraggeditemize/i;
const CHOICE_LABEL_RE = /(?:^\s*|[.]\s+)([A-Z][A-Za-z ]+?):\s/g;

/**
 * Parses a `\beginraggeditemize ... \endraggeditemize` choice list (e.g., Totemist
 * `Animal Instincts`/`+`, EquipmentTraining `Armor Expertise+`) into a structured
 * `pending_choice` payload carrying the extracted branch keys.
 */
function parseItemheadChoiceList(
  name: string,
  text: string,
): readonly PassiveModPayload[] | undefined {
  const match = CHOICE_ITEM_LIST_RE.exec(text);
  if (!match) {
    return undefined;
  }
  const labels: string[] = [];
  CHOICE_LABEL_RE.lastIndex = 0;
  let item: RegExpExecArray | null;
  while ((item = CHOICE_LABEL_RE.exec(match[1])) !== null) {
    labels.push(item[1].trim().toLowerCase().replace(/\s+/g, '_'));
  }
  if (labels.length === 0) {
    return undefined;
  }
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  return [
    {
      kind: 'pending_choice',
      owner: '5g',
      choiceKind: `itemhead_choice:${slug}:${labels.join(',')}`,
    },
  ];
}

const pc = (choiceKind: string): PassiveModPayload => ({
  kind: 'pending_choice',
  owner: '5g',
  choiceKind,
});
const nc = (note: string): PassiveModPayload => ({ kind: 'non_combat_access', note });
const rr = (rule: RollRuleKind, note?: string, value?: number): PassiveModPayload => ({
  kind: 'roll_rule',
  rule,
  ...(note ? { note } : {}),
  ...(value !== undefined ? { value } : {}),
});
const ru = (
  baseName: string,
  summary: string,
  newValue?: number,
  stat?: CompilerDerivedStatKey,
): PassiveModPayload => ({
  kind: 'rank_upgrade',
  baseName,
  summary,
  ...(stat ? { stat } : {}),
  ...(newValue !== undefined ? { newValue } : {}),
});

const ARCHETYPE_PASSIVE_TABLE: Readonly<Record<string, readonly PassiveModPayload[]>> = {
  'float like air': [nc('jump_height_equals_horizontal_wil')],
  'float like air+': [
    nc('horizontal_jump_bonus:+10'),
    { kind: 'tag_defense', mode: 'immune', tag: 'Falling' },
  ],
  'heart of air': [nc('midair_jump_landing_30ft')],
  'evasion+': [rr('evasion', 'brawn_fortitude_mental_area')],
  airdance: [nc('slow_fly_speed_15ft')],
  'darkstalker+': [ru('darkstalker', 'sense_groups_3', 3)],
  'bardic spells': [pc('bardic_spells')],
  'bardic lore': [nc('untrained_knowledge_rank_bonus')],
  virtuoso: [rr('action_economy', 'sustain_bardic_free_action')],
  'limitless recovery': [rr('action_economy', 'limitless_recover_second_wind')],
  unbreakable: [rr('injury_con_suppression', 'hp_floor_turn_start', 100)],
  rage: [nc('rage_flavor_intro')],
  'insensible rage': [rr('ignore_vital_wounds', 'during_rage_except_ko_death')],
  'titanic rage': [pc('titanic_rage_size_growth')],
  'animal companion': [pc('animal_companion_training')],
  'animal companion+': [pc('animal_companion_upgrade')],
  'tag-team takedown': [nc('tag_team_takedown_intro')],
  'survival bond': [nc('companion_shares_healing')],
  'beast bond+': [ru('beast_bond', 'creature_handling_6_comp_def_2', 6)],
  'know your enemy': [nc('accuracy_vs_knowledge_trained:+1')],
  'know your enemy+': [ru('know_your_enemy', 'accuracy_2_opposed_10', 2)],
  'experienced guide': [nc('ignore_natural_difficult_terrain')],
  "warden's warning": [rr('evasion', 'area_miss_no_damage_allies')],
  'vital discipline': [rr('ignore_vital_wounds', 'briefly_delay_vital_wound')],
  'equipment efficiency': [rr('action_economy', 'free_action_attune_draw_don')],
  'esoteric maneuvers': [pc('esoteric_maneuvers')],
  'esoteric weaponry': [pc('exotic_monk_weapon_proficiency')],
  'hunting styles': [pc('hunting_styles')],
  'tracking expert': [ru('quarry_tracking', 'track_20_and_teleport', 20)],
  'apex hunter': [nc('quarry_frightened_emotion')],
  'well rounded': [pc('lowest_3_defenses:+1')],
  'skill exemplar+': [ru('skill_exemplar', 'skill_2_desperate_exertion_1', 2)],
  'versatile expertise': [pc('non_highest_attr:+1')],
  'versatile expertise+': [pc('non_highest_2_attrs:+1')],
  'ki energy': [rr('power_attr_override', 'strike_as_magical')],
  'ki barrier': [
    { kind: 'optional_shield_armor', armorBonus: 1, durabilityBonus: 2, optionalShieldBonus: 1 },
  ],
  'ki manifestations': [pc('ki_manifestations')],
  'ki energy+': [pc('ki_energy_type:cold,electricity,fire')],
  'endless ki': [rr('action_economy', 'consecutive_different_ki_manifestation')],
  'versatile savagery': [pc('versatile_savagery_tag')],
  'primal rush': [rr('action_economy', 'free_sprint_once_per_turn')],
  'unarmed warrior': [
    {
      kind: 'weapon_override',
      weaponName: 'punch/kick',
      accuracy: 1,
      damageDice: { count: 1, size: 4 },
      addTag: 'Light',
    },
  ],
  'unarmed warrior+': [{ kind: 'derived_stat', stat: 'weapon_dice_increment', value: 1 }],
  'unarmed warrior++': [
    {
      kind: 'weapon_override',
      weaponName: 'punch/kick',
      accuracy: 2,
    },
  ],
  'perfect body': [pc('physical_attribute:+1')],
  'perfect body+': [ru('perfect_body', 'all_physical_attributes')],
  'keen vision': [
    { kind: 'scoped_modifier', target: 'longshot_penalty_reduction', value: 1 },
    nc('low_light_and_darkvision_60'),
  ],
  'keen vision+': [
    { kind: 'scoped_modifier', target: 'longshot_penalty_reduction', value: 2 },
    ru('darkvision', 'range_plus_120', 120),
  ],
  blindsight: [nc('blindsense_120_blindsight_60')],
  'specialized bulwark': [
    { kind: 'derived_stat', stat: 'armor_defense', value: 1 },
    pc('other_defense:+1'),
  ],
  'threatening influence': [nc('half_speed_emanation_small')],
  'threatening influence+': [ru('threatening_influence', 'medium_emanation_size_3')],
  'demanding challenger': [nc('goaded_extra_penalty:-2')],
  'lucky scoundrel': [rr('lucky_numbers', undefined, 1)],
  'lucky scoundrel+': [rr('lucky_numbers', undefined, 2)],
  'fool them twice': [rr('action_economy', 'fool_them_once_twice_per_rest')],
  'no need for violence': [nc('combat_start_init_penalty:-5')],
  'battle tactics': [pc('battle_tactics')],
  'totem animal': [pc('totem_animal')],
  'totem animal+': [ru('totem_animal', 'improve')],
  'totem animal++': [ru('totem_animal', 'improve_further')],
  'feral frenzy': [rr('action_economy', 'frenzy_points_max_4')],
  'feel the flow of life': [nc('lifesense_120_lifesight_30')],
  'feel the flow of life+': [ru('feel_the_flow_of_life', 'lifesense_240_lifesight_60')],
  'transcend exertion': [nc('max_stamina_plus_archetype_rank')],
  'transcend emotion': [
    { kind: 'tag_defense', mode: 'immune', tag: 'Emotion' },
    nc('immune_frightened_panicked_goaded'),
  ],
  'transcend mortality': [
    { kind: 'tag_defense', mode: 'immune', tag: 'Life' },
    nc('immune_aging_penalties'),
  ],
  'wild maneuvers': [pc('wild_maneuvers')],
  // --- cleric ---
  'domain aspect+': [pc('domain_aspect_additional')],
  miracle: [rr('action_economy', 'request_miracle_standard_action')],
  'domain mastery': [pc('domain_mastery')],
  'domain mastery+': [pc('domain_mastery_additional')],
  'miracle+': [rr('action_economy', 'miracle_no_stamina_cost')],
  "healer's grace": [
    nc('non_armor_defenses:+1_until_attack_living'),
    rr('action_economy', 'briefly_lose_bonus_on_attack_living'),
  ],
  'called to the needy': [rr('action_economy', 'turn_start_sense_and_teleport_injured_ally')],
  'called to the needy+': [ru('called_to_the_needy', 'no_los_loe_extreme_range')],
  'spread the word': [rr('action_economy', 'expand_area_category_gain_auditory')],
  'steady oration': [nc('allies_hear_immune_dazed')],
  'spread the word+': [ru('spread_the_word', 'allies_take_half_damage')],
  'name the faithful': [rr('action_economy', 'double_range_no_los_loe_named_allies')],
  // --- paladin ---
  'aligned aura': [pc('aligned_aura')],
  'aligned immunity': [pc('aligned_immunity')],
  'aligned aura+': [ru('aligned_aura', 'large_emanation_improve')],
  'aligned immunity+': [ru('aligned_immunity', 'shared_with_allies_in_aura')],
  'aligned aura++': [ru('aligned_aura', 'huge_emanation_full_power')],
  'divine conduit': [rr('action_economy', 'add_adjacent_secondary_target_to_spell')],
  'divine spell versatility': [pc('divine_spell_versatility')],
  'divine conduit+': [ru('divine_conduit', 'second_secondary_target_10ft', 2)],
  'lay on hands+': [ru('lay_on_hands', 'remove_vital_wound_for_2_stamina_else_focused')],
  'last to fall': [
    nc('vital_wound_penalty:-1_per_wound'),
    rr('ignore_vital_wounds', 'remove_1_stamina_on_vital_wound'),
  ],
  'zealous fixation': [rr('action_economy', 'reroll_attacks_vs_missed_strike_target')],
  // --- votive ---
  'sacrificial covenant': [pc('sacrificial_covenant')],
  'covenant of power': [pc('covenant_of_power')],
  'exchange soul fragment': [nc('exchange_soul_fragment_intro')],
  'sacrificial covenant+': [ru('sacrificial_covenant', 'improve')],
  'exchange vitality': [nc('exchange_vitality_intro')],
  'sacrificial covenant++': [ru('sacrificial_covenant', 'full_potential')],
  'pact spells': [pc('pact_spells')],
  'desperate pact': [rr('action_economy', 'desperate_exertion_hp_penalty_no_stamina')],
  soulblade: [rr('power_attr_override', 'all_strikes_magical')],
  'body and soul as one': [pc('body_and_soul_as_one')],
  'soulforged spell': [pc('soulforged_spell')],
  'soulforged weaponry': [pc('soulforged_weaponry')],
  'soulbound resilience': [
    { kind: 'derived_stat', stat: 'durability', value: 3 },
    nc('half_resurrection_penalties'),
  ],
  'body and soul as one+': [ru('body_and_soul_as_one', 'improve')],
  'soulforged spell+': [ru('soulforged_spell', 'additional_spell_rank_5', 5)],
  'soulforged armory': [pc('soulforged_armory')],
  // --- druid ---
  'elemental spell': [nc('elemental_spell_nature_access')],
  'elemental infusion': [nc('elemental_infusion_non_nature_intro')],
  'elemental tranquility': [
    { kind: 'tag_defense', mode: 'resistant', tag: 'Air' },
    { kind: 'tag_defense', mode: 'resistant', tag: 'Earth' },
    { kind: 'tag_defense', mode: 'resistant', tag: 'Water' },
  ],
  'nature spells': [nc('nature_magic_spellcasting_access')],
  'plant channeling': [rr('action_economy', 'plant_targeting_proxy_short_range')],
  'draw upon the healing land': [
    rr('action_economy', 'grounded_turn_end_healing_rank_doubled_stationary'),
  ],
  'ensnaring earth': [nc('grounded_tiny_emanation_difficult_terrain_small_undergrowth')],
  'draw upon the healing land+': [
    ru('draw_upon_the_healing_land', 'healing_twice_archetype_rank', 2),
  ],
  'ancient of the grove': [
    nc('vital_wound_penalty:-1_per_wound'),
    rr('ignore_vital_wounds', 'spend_3_stamina_remove_vital_wound_when_stationary_healing'),
  ],
  'wild aspects': [pc('wild_aspects')],
  'animal shape': [nc('wild_aspect_full_animal_shapeshift')],
  'shift body+': [ru('shift_body', 'loses_attune_lasts_until_reused')],
  'hybrid aspect': [rr('action_economy', 'two_wild_aspects_for_2_stamina_10min')],
  // --- sorcerer ---
  'draconic bloodline': [pc('draconic_bloodline')],
  'draconic sphere': [pc('draconic_sphere')],
  'draconic flight': [nc('average_glide_and_brief_fly_15ft_on_draconic_spell')],
  'draconic immunity': [pc('draconic_immunity')],
  'innate magic': [nc('arcane_spells_no_somatic_or_verbal_components')],
  'intuitive echo': [rr('action_economy', 'trace_magical_ability_medium_range')],
  'implement freedom': [nc('implement_benefit_without_holding')],
  'arcane infusion+': [pc('non_constitution_attribute:+1')],
  'intuitive echo+': [ru('intuitive_echo', 'distant_range_persist_3', 3)],
  'mystic supremacy': [
    {
      kind: 'scoped_modifier',
      target: 'all_defenses',
      value: 1,
      note: 'against_magical_attacks',
    },
    nc('immune_magical_attacks_rank_6_or_lower'),
  ],
  wildspell: [rr('action_economy', 'wild_magic_roll_1d10_on_damaging_spell')],
  'chaotic exertion': [rr('action_economy', 'desperate_exertion_reroll_twice_and_wild_magic')],
  'chaotic exertion+': [rr('action_economy', 'desperate_exertion_free_once_per_short_rest')],
  'wildspell+': [rr('action_economy', 'wild_magic_roll_bonus', 2)],
  // --- wizard ---
  'portable workshop': [nc('portable_alchemy_workshop')],
  'alchemical precision': [nc('alchemical_items_accuracy:+1')],
  'experienced quaffing': [
    rr('action_economy', 'drink_2_alchemical_doses_same_standard_action', 2),
  ],
  'intricate spell': [rr('action_economy', 'intricate_spell_acc_1_def_minus_2')],
  'expert metamage': [nc('insight_points_2_metamagic_per_point')],
  'contingency+': [ru('contingency', 'stamina_cost_1', 1)],
  'contingency++': [ru('contingency', 'extra_attunement_point_max_3_contingencies', 3)],
  // --- uncommon species (Stage 5g-3) ---
  // Automaton
  'sharpening slash': [nc('sharpening_slash_intro')],
  'embedded apparel': [nc('embed_magic_apparel_extra_slot_and_attune')],
  reassembly: [rr('ignore_vital_wounds', 'replace_parts_10min_3_stamina_resurrect_8hr')],
  'artificial mind': [
    { kind: 'tag_defense', mode: 'immune', tag: 'Compulsion' },
    { kind: 'tag_defense', mode: 'immune', tag: 'Emotion' },
  ],
  'infinite edge': [rr('action_economy', 'always_honed_empowered_instead')],
  // Dragon
  'dragonic wealth': [nc('draconic_wealth_rank_items')],
  'dragon breath': [nc('dragon_breath_intro')],
  'draconic power': [rr('power_attr_override', 'half_str_to_magical_half_wil_to_mundane')],
  'consume wealth': [nc('consume_wealth_intro')],
  'draconic bulk': [
    { kind: 'attribute', attribute: 'dexterity', value: -1 },
    { kind: 'attribute', attribute: 'strength', value: 1 },
    { kind: 'attribute', attribute: 'constitution', value: 1 },
    { kind: 'derived_stat', stat: 'weapon_dice_increment', value: 1 },
    nc('size_medium_base_speed_30'),
  ],
  'draconic bulk+': [
    { kind: 'attribute', attribute: 'dexterity', value: -1 },
    { kind: 'attribute', attribute: 'strength', value: 1 },
    { kind: 'derived_stat', stat: 'armor_defense', value: 1 },
    { kind: 'derived_stat', stat: 'weapon_dice_increment', value: 1 },
    ru('draconic_bulk', 'size_large_base_speed_40_dex_-2_str_+2_wdi_+2', 2),
  ],
  'draconic hoard': [nc('draconic_hoard_rank7_con_rank8_attune')],
  // Dryad
  'tree stride': [nc('walk_through_and_meld_living_trees_heal_half')],
  'tree stride+': [nc('teleport_between_living_plants')],
  'natural speech': [nc('speak_with_plants_and_animals')],
  'fey charm': [nc('fey_charm_intro')],
  'tree bond+': [ru('tree_bond', 'grove_doubles_tree_bond_and_enchanting_appearance')],
  'acorns of life': [rr('action_economy', 'throw_acorn_grow_tree_minor_action', 10)],
  // Harpy
  'luring song': [nc('luring_song_intro')],
  'sharp talons': [
    { kind: 'derived_stat', stat: 'weapon_dice_increment', value: 1 },
    nc('talons_gain_keen_tag'),
  ],
  'siren song': [nc('siren_song_intro')],
  'caress the enthralled': [nc('accuracy_vs_luring_or_siren_song:+2')],
  'harpy wings+': [ru('harpy_wings', 'average_fly_30ft_unsteady_penalty_minus_1')],
  'mythic siren': [nc('luring_and_siren_song_accuracy:+5_subtle_tag')],
  // Incarnation
  'essence spike': [nc('essence_spike_intro')],
  'essence infusion+': [ru('essence_infusion', 'immune_instead_of_resistant_accuracy_+1', 1)],
  'intrinsic essence': [pc('intrinsic_essence_attune_spell')],
  // Naiad
  'water bond': [nc('water_bond_conditional_power_and_vital_rolls')],
  'fluid freedom': [nc('water_tag_and_exclude_allies_while_water_bonded')],
  'freshwater fountain': [rr('action_economy', 'create_water_ritual_no_stamina')],
  'aqueous form': [rr('action_economy', 'cast_aqueous_form_attune_no_components')],
  // Oozeborn
  'acidic pseudopod': [nc('pseudopod_natural_weapon_1d8_acid_long')],
  'ingest object': [nc('ingest_object_intro')],
  'compressible body+': [nc('squeezing_penalty_reduction:1')],
  'acidic pseudopod+': [{ kind: 'derived_stat', stat: 'weapon_dice_increment', value: 1 }],
  'third arm': [nc('mold_body_3_arms_pseudopods_light_tag')],
  // Treant
  'animate plants': [nc('animate_plants_intro')],
  'tall as the noble pine': [
    { kind: 'attribute', attribute: 'strength', value: 1 },
    { kind: 'attribute', attribute: 'dexterity', value: -1 },
    nc('size_large_no_speed_increase'),
  ],
  'ingrained healing+': [ru('ingrained_healing', 'heal_twice_rank_remove_condition_no_stamina', 2)],
  'tall as the noble pine+': [
    { kind: 'attribute', attribute: 'strength', value: 1 },
    { kind: 'attribute', attribute: 'dexterity', value: -1 },
    ru('tall_as_the_noble_pine', 'size_huge_base_speed_40_str_+2_dex_-2', 2),
  ],
  // Troll
  regeneration: [rr('action_economy', 'regen_rank_hp_turn_end_suppressed_by_acid_fire')],
  'tough hide': [nc('max_hp_bonus_equals_durability')],
  'tough hide+': [ru('tough_hide', 'max_hp_bonus_twice_durability', 2)],
  tusks: [{ kind: 'derived_stat', stat: 'weapon_dice_increment', value: 1 }],
  'regeneration+': [ru('regeneration', 'twice_rank_remove_vital_wound_3_stamina', 2)],
  'hulking size': [nc('size_large_base_speed_40')],
  // Vampire
  'blood drain': [rr('action_economy', 'bite_spend_1_stamina_heal_damage_dealt')],
  'gentle fangs': [nc('bite_nonlethal_or_subdual_no_wake')],
  'sheltering coffin': [nc('home_coffin_long_rest_recover_2_vital_wounds')],
  'charming gaze': [nc('charming_gaze_intro')],
  'creature of the night': [nc('creature_of_the_night_intro')],
  'reviving coffin': [nc('home_coffin_resurrect_24h')],
  'unholy resilience': [
    { kind: 'derived_stat', stat: 'armor_defense', value: 1 },
    { kind: 'derived_stat', stat: 'brawn', value: 1 },
    { kind: 'derived_stat', stat: 'reflex', value: 1 },
    { kind: 'derived_stat', stat: 'mental', value: 1 },
    { kind: 'derived_stat', stat: 'fortitude', value: -2 },
  ],
  'dominating gaze': [nc('dominating_gaze_intro')],
  'blood drain+': [ru('blood_drain', 'no_stamina_cost_brief_cooldown')],
  'reviving coffin+': [ru('reviving_coffin', 'limit_5_home_coffins', 5)],
};

/**
 * Parses `Armor Expertise`'s conditional Light/Medium/Heavy armor class block.
 * Why: legacy `fighter.ts:573-582` hardcoded Light (`+10` speed) regardless of worn armor;
 * the compiler preserves all three armor-class branches from the `.tex` text.
 */
export function parseArmorExpertise(text: string): PassiveModPayload | undefined {
  const lightMatch = /Light or unarmored:\s*You gain a \+(\d+)\s*foot bonus to your speed/i.exec(
    text,
  );
  const mediumMatch =
    /Medium:[\s\S]*?maximum Armor defense bonus you can gain from Dexterity is \+(\d+)/i.exec(text);
  const heavyMatch =
    /Heavy:\s*You gain a \+(\d+) bonus to your Armor,\s*Brawn,\s*and Fortitude/i.exec(text);
  if (!lightMatch || !mediumMatch || !heavyMatch) {
    return undefined;
  }
  return {
    kind: 'armor_class_conditional',
    lightSpeed: Number.parseInt(lightMatch[1], 10),
    mediumMaxDex: Number.parseInt(mediumMatch[1], 10),
    heavyDefenseBonus: Number.parseInt(heavyMatch[1], 10),
  };
}

/**
 * Parses a single sentence for static attribute bonuses, derived-stat bonuses,
 * conditional Constitution durability bonuses, or tag defense modifiers.
 * Structured for reuse by feat and archetype passive parsers.
 */
export function parseStatBonuses(sentence: string): readonly PassiveModPayload[] | undefined {
  const clean = sentence
    .replace(/\s*\(see [^)]+\)/gi, '')
    .replace(/\u2019/g, "'")
    .trim();

  // `If your Constitution is 4 or higher, you gain an additional +2 durability bonus.`
  // Why: legacy `barbarian.ts:527-541` omitted Battle-Scarred's conditional Con >= 4 durability bonus.
  const attrCondMatch =
    /^If your (Strength|Dexterity|Constitution|Intelligence|Perception|Willpower) is (\d+) or higher,\s*you gain an additional \+(\d+)(?:\s+(durability))? bonus\.?$/i.exec(
      clean,
    );
  if (attrCondMatch) {
    const attr = attrCondMatch[1].toLowerCase();
    const threshold = Number.parseInt(attrCondMatch[2], 10);
    const value = Number.parseInt(attrCondMatch[3], 10);
    if (attr === 'constitution' && attrCondMatch[4]?.toLowerCase() === 'durability') {
      return [{ kind: 'derived_stat', stat: 'durability', value, minConstitution: threshold }];
    }
    return [
      {
        kind: 'rank_upgrade',
        baseName: `conditional_${attr}`,
        summary: `${attr}>=${threshold}:+${value}`,
        newValue: value,
      },
    ];
  }

  // `The durability bonus increases to +8, and the injury point modifier increases to 20.`
  const battleScarredUpgradeMatch =
    /^The durability bonus increases to \+(\d+),\s*and the injury point modifier increases to (\d+)\.?$/i.exec(
      clean,
    );
  if (battleScarredUpgradeMatch) {
    return [
      {
        kind: 'rank_upgrade',
        baseName: 'battle_scarred',
        summary: clean,
        stat: 'durability',
        newValue: Number.parseInt(battleScarredUpgradeMatch[1], 10),
      },
      {
        kind: 'rank_upgrade',
        baseName: 'battle_scarred_injury_point',
        summary: clean,
        stat: 'injury_point',
        newValue: Number.parseInt(battleScarredUpgradeMatch[2], 10),
      },
    ];
  }

  // `This durability bonus increases to +4, and the vital roll bonus increases to +2.`
  const dualRankUpgradeMatch =
    /^(?:This|The) ([a-z ]+?) bonus increases to \+(\d+),\s*and the ([a-z ]+?) bonus increases to \+(\d+)\.?$/i.exec(
      clean,
    );
  if (dualRankUpgradeMatch) {
    const firstRaw = dualRankUpgradeMatch[1].trim().toLowerCase();
    const secondRaw = dualRankUpgradeMatch[3].trim().toLowerCase();
    const firstStat = DERIVED_STAT_NAMES[firstRaw] ?? DERIVED_STAT_NAMES[`${firstRaw}s`];
    const secondStat = DERIVED_STAT_NAMES[secondRaw] ?? DERIVED_STAT_NAMES[`${secondRaw}s`];
    return [
      {
        kind: 'rank_upgrade',
        baseName: firstRaw.replace(/\s+/g, '_'),
        summary: clean,
        ...(firstStat ? { stat: firstStat } : {}),
        newValue: Number.parseInt(dualRankUpgradeMatch[2], 10),
      },
      {
        kind: 'rank_upgrade',
        baseName: secondRaw.replace(/\s+/g, '_'),
        summary: clean,
        ...(secondStat ? { stat: secondStat } : {}),
        newValue: Number.parseInt(dualRankUpgradeMatch[4], 10),
      },
    ];
  }

  // Generic rank-upgrade delta: `The [power/speed/...] bonus(es) increase(s) to +2( feet).`
  const rankUpgradeMatch =
    /^The (?:([a-z ]+?) )?bonus(?:es)?(?: (?:from|for) [^.]+?)? increases? to \+(\d+)(?: feet)?\.?$/i.exec(
      clean,
    );
  if (rankUpgradeMatch) {
    const label = (rankUpgradeMatch[1] ?? 'bonus').trim().toLowerCase().replace(/\s+/g, '_');
    const stat = DERIVED_STAT_NAMES[label];
    return [
      {
        kind: 'rank_upgrade',
        baseName: label,
        summary: clean,
        ...(stat ? { stat } : {}),
        newValue: Number.parseInt(rankUpgradeMatch[2], 10),
      },
    ];
  }

  // `You gain a +1 bonus to all defenses.`
  const allDefsMatch = /^You gain a \+(\d+) bonus to all defenses\.?$/i.exec(clean);
  if (allDefsMatch) {
    return [
      {
        kind: 'scoped_modifier',
        target: 'all_defenses',
        value: Number.parseInt(allDefsMatch[1], 10),
      },
    ];
  }

  // `You gain a +1 bonus to your Armor and Reflex defenses.`
  const dualDefMatch =
    /^(?:While [^,]+,\s*)?[Yy]ou gain a \+(\d+) bonus to your (Armor|Brawn|Fortitude|Reflex|Mental) and (Armor|Brawn|Fortitude|Reflex|Mental) defenses\.?$/i.exec(
      clean,
    );
  if (dualDefMatch) {
    const value = Number.parseInt(dualDefMatch[1], 10);
    const first = DEFENSE_STAT_NAMES[dualDefMatch[2].toLowerCase()];
    const second = DEFENSE_STAT_NAMES[dualDefMatch[3].toLowerCase()];
    if (first && second) {
      return [
        { kind: 'derived_stat', stat: first, value },
        { kind: 'derived_stat', stat: second, value },
      ];
    }
  }

  // `You gain a +2 bonus to your Mental defense, and you are resistant to Emotion attacks.`
  const defAndTagMatch =
    /^You gain a \+(\d+) bonus to your (Armor|Brawn|Fortitude|Reflex|Mental) defense,\s*and you are (immune|resistant|vulnerable) to ([A-Za-z]+) attacks\.?$/i.exec(
      clean,
    );
  if (defAndTagMatch) {
    const stat = DEFENSE_STAT_NAMES[defAndTagMatch[2].toLowerCase()];
    if (stat) {
      return [
        { kind: 'derived_stat', stat, value: Number.parseInt(defAndTagMatch[1], 10) },
        {
          kind: 'tag_defense',
          mode: defAndTagMatch[3].toLowerCase() as 'immune' | 'resistant' | 'vulnerable',
          tag: defAndTagMatch[4],
        },
      ];
    }
  }

  // `You gain a +1 accuracy bonus.` / `You gain a +1 accuracy bonus with strikes.`
  const accBonusMatch =
    /^You gain a \+(\d+) (accuracy|brawling accuracy|mundane power|magical power) bonus( with strikes)?\.?$/i.exec(
      clean,
    );
  if (accBonusMatch) {
    const rawStat = accBonusMatch[2].toLowerCase();
    const statKey: CompilerDerivedStatKey | undefined =
      rawStat === 'accuracy' && accBonusMatch[3]
        ? 'accuracy_with_strikes'
        : DERIVED_STAT_NAMES[rawStat];
    if (statKey) {
      return [
        { kind: 'derived_stat', stat: statKey, value: Number.parseInt(accBonusMatch[1], 10) },
      ];
    }
  }

  // Skill bonus sentences (single, multi, all Knowledge, or paired with vital rolls).
  const skillVitalMatch =
    /^You gain a \+\d+ bonus to (?:your|the) ([A-Za-z ]+?) skill and a \+(\d+) bonus to vital rolls\.?$/i.exec(
      clean,
    );
  if (skillVitalMatch) {
    return [
      { kind: 'non_combat_access', note: `skill_bonus:${skillVitalMatch[1].trim().toLowerCase()}` },
      { kind: 'derived_stat', stat: 'vital_rolls', value: Number.parseInt(skillVitalMatch[2], 10) },
    ];
  }
  const skillOnlyMatch =
    /^You gain a \+\d+ bonus to (?:your|the|all) ([A-Za-z, ]+?) skills?\.?$/i.exec(clean);
  if (skillOnlyMatch) {
    return [nc(`skill_bonus:${skillOnlyMatch[1].trim().toLowerCase()}`)];
  }
  const companionDefMatch =
    /^(?:In addition,\s*)?your animal companion gains a \+(\d+) bonus to its defenses\.?$/i.exec(
      clean,
    );
  if (companionDefMatch) {
    return [nc(`companion_defense_bonus:+${companionDefMatch[1]}`)];
  }

  // `However, you also increase your injury point by 4.`
  const injuryMatch = /^However,\s*you also increase your injury point by (\d+)\.?$/i.exec(clean);
  if (injuryMatch) {
    return [
      {
        kind: 'derived_stat',
        stat: 'injury_point',
        value: Number.parseInt(injuryMatch[1], 10),
      },
    ];
  }

  // `You gain a +1 bonus to your accuracy and Mental defense.`
  // `You gain a +1 bonus to your accuracy and maximum stamina.`
  const accAndDefOrStatMatch =
    /^You gain a \+(\d+) bonus to your (accuracy|brawling accuracy|accuracy with strikes) and (?:(Armor|Brawn|Fortitude|Reflex|Mental) defense|(maximum stamina|durability|injury point|attunement points))\.?$/i.exec(
      clean,
    );
  if (accAndDefOrStatMatch) {
    const value = Number.parseInt(accAndDefOrStatMatch[1], 10);
    const accKey = DERIVED_STAT_NAMES[accAndDefOrStatMatch[2].toLowerCase()];
    const secondKey = accAndDefOrStatMatch[3]
      ? DEFENSE_STAT_NAMES[accAndDefOrStatMatch[3].toLowerCase()]
      : DERIVED_STAT_NAMES[accAndDefOrStatMatch[4].toLowerCase()];
    if (accKey && secondKey) {
      return [
        { kind: 'derived_stat', stat: accKey, value },
        { kind: 'derived_stat', stat: secondKey, value },
      ];
    }
  }

  // `You gain a +2 bonus to your Mental defense and maximum stamina.`
  const dualMentalStamMatch =
    /^You gain a \+(\d+) bonus to your (Armor|Brawn|Fortitude|Reflex|Mental) defense and (maximum stamina|durability|injury point|attunement points)\.?$/i.exec(
      clean,
    );
  if (dualMentalStamMatch) {
    const value = Number.parseInt(dualMentalStamMatch[1], 10);
    const defKey = DEFENSE_STAT_NAMES[dualMentalStamMatch[2].toLowerCase()];
    const statKey = DERIVED_STAT_NAMES[dualMentalStamMatch[3].toLowerCase()];
    if (defKey && statKey) {
      return [
        { kind: 'derived_stat', stat: defKey, value },
        { kind: 'derived_stat', stat: statKey, value },
      ];
    }
  }

  // `You gain a +1 bonus to your Brawn defense and your brawling accuracy.`
  // Why: legacy `barbarian.ts:631-639` omitted Savage Precision's `+1` Brawn defense bonus.
  const dualDefAccMatch =
    /^You gain a \+(\d+) bonus to your (Armor|Brawn|Fortitude|Reflex|Mental) defense and your (brawling accuracy|accuracy with strikes|accuracy|mundane power|magical power)\.?$/i.exec(
      clean,
    );
  if (dualDefAccMatch) {
    const value = Number.parseInt(dualDefAccMatch[1], 10);
    const defKey = DEFENSE_STAT_NAMES[dualDefAccMatch[2].toLowerCase()];
    const statKey = DERIVED_STAT_NAMES[dualDefAccMatch[3].toLowerCase()];
    if (defKey && statKey) {
      return [
        { kind: 'derived_stat', stat: defKey, value },
        { kind: 'derived_stat', stat: statKey, value },
      ];
    }
  }

  // `You gain a +2 bonus to your Knowledge (souls) skill and a +1 bonus to your magical power.`
  const skillAndPowerMatch =
    /^You gain a \+\d+ bonus to (?:your|the) ([A-Za-z]+(?:\s*\([^)]+\))?) skill and a \+(\d+) bonus to your (mundane power|magical power)\.?$/i.exec(
      clean,
    );
  if (skillAndPowerMatch) {
    const statKey = DERIVED_STAT_NAMES[skillAndPowerMatch[3].toLowerCase()];
    if (statKey) {
      return [
        {
          kind: 'non_combat_access',
          note: `skill_bonus:${skillAndPowerMatch[1].trim().toLowerCase()}`,
        },
        {
          kind: 'derived_stat',
          stat: statKey,
          value: Number.parseInt(skillAndPowerMatch[2], 10),
        },
      ];
    }
  }

  // `You gain a +1 bonus to your magical power and a +2 bonus to the Knowledge (arcana) skill.`
  const powerAndSkillMatch =
    /^You gain a \+(\d+) bonus to your (mundane power|magical power) and a \+\d+ bonus to (?:your|the) ([A-Za-z]+(?:\s*\([^)]+\))?) skill\.?$/i.exec(
      clean,
    );
  if (powerAndSkillMatch) {
    const statKey = DERIVED_STAT_NAMES[powerAndSkillMatch[2].toLowerCase()];
    if (statKey) {
      return [
        {
          kind: 'derived_stat',
          stat: statKey,
          value: Number.parseInt(powerAndSkillMatch[1], 10),
        },
        {
          kind: 'non_combat_access',
          note: `skill_bonus:${powerAndSkillMatch[3].trim().toLowerCase()}`,
        },
      ];
    }
  }

  // `You gain a +1 bonus to your magical power and mundane power.`
  const dualPowerMatch =
    /^You gain a \+(\d+) bonus to your (magical power|mundane power) and (magical power|mundane power)\.?$/i.exec(
      clean,
    );
  if (dualPowerMatch) {
    const value = Number.parseInt(dualPowerMatch[1], 10);
    const first = DERIVED_STAT_NAMES[dualPowerMatch[2].toLowerCase()];
    const second = DERIVED_STAT_NAMES[dualPowerMatch[3].toLowerCase()];
    if (first && second && first !== second) {
      return [
        { kind: 'derived_stat', stat: first, value },
        { kind: 'derived_stat', stat: second, value },
      ];
    }
  }

  // `You gain a +2 bonus to your Fortitude defense and a +1 bonus to your vital rolls.`
  const defAndStatBonusMatch =
    /^You gain a \+(\d+) bonus to your (Armor|Brawn|Fortitude|Reflex|Mental) defense and a \+(\d+) bonus to your (vital rolls|maximum stamina|durability|injury point|attunement points)\.?$/i.exec(
      clean,
    );
  if (defAndStatBonusMatch) {
    const defKey = DEFENSE_STAT_NAMES[defAndStatBonusMatch[2].toLowerCase()];
    const statKey = DERIVED_STAT_NAMES[defAndStatBonusMatch[4].toLowerCase()];
    if (defKey && statKey) {
      return [
        { kind: 'derived_stat', stat: defKey, value: Number.parseInt(defAndStatBonusMatch[1], 10) },
        {
          kind: 'derived_stat',
          stat: statKey,
          value: Number.parseInt(defAndStatBonusMatch[3], 10),
        },
      ];
    }
  }

  // `You gain a +1 bonus to your Intelligence and Willpower.`
  const dualAttrMatch =
    /^You gain a \+(\d+) bonus to your (Strength|Dexterity|Constitution|Intelligence|Perception|Willpower) and (Strength|Dexterity|Constitution|Intelligence|Perception|Willpower)\.?$/i.exec(
      clean,
    );
  if (dualAttrMatch) {
    const value = Number.parseInt(dualAttrMatch[1], 10);
    const first = ATTRIBUTE_NAMES[dualAttrMatch[2].toLowerCase()];
    const second = ATTRIBUTE_NAMES[dualAttrMatch[3].toLowerCase()];
    if (first && second) {
      return [
        { kind: 'attribute', attribute: first, value },
        { kind: 'attribute', attribute: second, value },
      ];
    }
  }

  // `You gain a +1 bonus to your Dexterity.` / `You gain a +1 enhancement bonus to your Constitution.`
  const attrMatch =
    /^(?:While [^,]+,\s*)?[Yy]ou gain a \+(\d+) (?:enhancement )?bonus to your (Strength|Dexterity|Constitution|Intelligence|Wisdom|Willpower|Charisma|Perception)\.?$/i.exec(
      clean,
    );
  if (attrMatch) {
    const attribute = ATTRIBUTE_NAMES[attrMatch[2].toLowerCase()];
    if (attribute) {
      return [{ kind: 'attribute', attribute, value: Number.parseInt(attrMatch[1], 10) }];
    }
  }

  // `While wearing body armor, you gain a +1 bonus to your Armor defense.`
  const defMatch =
    /^(?:While [^,]+,\s*)?[Yy]ou gain a \+(\d+) bonus to your (Armor|Brawn|Fortitude|Reflex|Mental) defense\.?$/i.exec(
      clean,
    );
  if (defMatch) {
    const stat = DEFENSE_STAT_NAMES[defMatch[2].toLowerCase()];
    if (stat) {
      return [{ kind: 'derived_stat', stat, value: Number.parseInt(defMatch[1], 10) }];
    }
  }

  // `You gain a +4 bonus to your durability.` / `You gain a +10 foot bonus to your speed.`
  const derivedMatch =
    /^(?:In addition,\s*)?(?:While [^,]+,\s*)?[Yy]ou gain a \+(\d+)(?: foot| feet)? bonus to(?: your)? (hit points|maximum hit points|injury point|maximum stamina|attunement points|brawling accuracy|accuracy with strikes|accuracy|mundane power|magical power|speed|vital rolls|durability|initiative)\.?$/i.exec(
      clean,
    );
  if (derivedMatch) {
    const stat = DERIVED_STAT_NAMES[derivedMatch[2].toLowerCase()];
    if (stat) {
      return [{ kind: 'derived_stat', stat, value: Number.parseInt(derivedMatch[1], 10) }];
    }
  }

  // `You gain 2 additional metamagic abilities.`
  const metamagicMatch = /^You gain (\d+) additional metamagic abilities\.?$/i.exec(clean);
  if (metamagicMatch) {
    return [pc('metamagic')];
  }

  // `You gain an additional alchemical discovery ability.`
  if (/^You gain an additional alchemical discovery ability\.?$/i.test(clean)) {
    return [pc('alchemical_discovery')];
  }

  // `You learn an additional pact spell.` / `You learn an additional nature spell.`
  if (/^You learn an additional pact spell\.?$/i.test(clean)) {
    return [nc('pact_spell_knowledge')];
  }
  if (/^You learn an additional nature spell\.?$/i.test(clean)) {
    return [nc('nature_spell_knowledge')];
  }
  if (/^You learn an additional spell with this ability\.?$/i.test(clean)) {
    return [nc('additional_ability_spell')];
  }

  // `You are resistant to Poison attacks and immune to being sickened.`
  const resistAndImmuneMatch =
    /^You are (immune|resistant|vulnerable) to ([A-Za-z]+) attacks and immune to being ([a-z]+)\.?$/i.exec(
      clean,
    );
  if (resistAndImmuneMatch) {
    const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
    return [
      {
        kind: 'tag_defense',
        mode: resistAndImmuneMatch[1].toLowerCase() as 'immune' | 'resistant' | 'vulnerable',
        tag: resistAndImmuneMatch[2],
      },
      { kind: 'tag_defense', mode: 'immune', tag: cap(resistAndImmuneMatch[3]) },
    ];
  }

  // `In addition, you are immune to being dazed.` / `You are immune to being frightened and panicked.`
  const immuneConditionMatch =
    /^(?:In addition,\s*)?[Yy]ou are immune to being ([a-z]+)(?: and ([a-z]+))?\.?$/i.exec(clean);
  if (immuneConditionMatch) {
    const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
    const out: PassiveModPayload[] = [
      { kind: 'tag_defense', mode: 'immune', tag: cap(immuneConditionMatch[1]) },
    ];
    if (immuneConditionMatch[2]) {
      out.push({ kind: 'tag_defense', mode: 'immune', tag: cap(immuneConditionMatch[2]) });
    }
    return out;
  }

  // `You are resistant to attacks with the Fire tag.` / `In addition, you are immune to Poison attacks.`
  const tagDefMatch =
    /^(?:In addition,\s*)?[Yy]ou are (immune|resistant|vulnerable) to (?:attacks (?:with|from) the )?([A-Za-z]+)(?: tag| attacks)?\.?$/i.exec(
      clean,
    );
  if (tagDefMatch) {
    return [
      {
        kind: 'tag_defense',
        mode: tagDefMatch[1].toLowerCase() as 'immune' | 'resistant' | 'vulnerable',
        tag: tagDefMatch[2],
      },
    ];
  }

  return undefined;
}

/**
 * Parses conditional modifier blocks shared across archetype and feat passives.
 * Currently handles `Armor Expertise` conditional armor-class scaling.
 */
export function parseConditionalModifiers(text: string): readonly PassiveModPayload[] | undefined {
  const armorExpertise = parseArmorExpertise(text);
  if (armorExpertise) {
    return [armorExpertise];
  }
  return undefined;
}

/**
 * Extension hook for archetype-only choice-container / non-combat / passive rules.
 * Wave 4a appends declarative entries here without editing `passive_classifiers.ts`
 * or `passive_parser.ts`.
 */
export function classifyArchetypePassive(
  name: string,
  text: string,
): readonly PassiveModPayload[] | undefined {
  const itemhead = parseItemheadChoiceList(name, text);
  if (itemhead) {
    return itemhead;
  }
  const lowerName = name.trim().toLowerCase();
  if (lowerName === 'school specialization+') {
    return [
      ru(
        'school_specialization',
        text.toLowerCase().includes('full potential') ? 'full_potential' : 'improve',
      ),
    ];
  }
  if (lowerName === 'draconic mind') {
    return text.toLowerCase().includes('if your constitution is higher')
      ? [pc('draconic_mind_int_per_wil:+1_or_+2_if_con_higher')]
      : undefined;
  }
  return ARCHETYPE_PASSIVE_TABLE[lowerName];
}
