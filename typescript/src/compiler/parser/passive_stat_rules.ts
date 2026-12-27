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
  'unarmed warrior': [nc('unarmed_natural_weapon:+1_1d4_light')],
  'unarmed warrior+': [{ kind: 'derived_stat', stat: 'weapon_dice_increment', value: 1 }],
  'unarmed warrior++': [ru('unarmed_warrior', 'accuracy_2', 2)],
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

  // `You gain a +1 bonus to your Dexterity.` (or any RiseAttribute)
  const attrMatch =
    /^(?:While [^,]+,\s*)?[Yy]ou gain a \+(\d+) bonus to your (Strength|Dexterity|Constitution|Intelligence|Wisdom|Willpower|Charisma|Perception)\.?$/i.exec(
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

  // `You are resistant to attacks with the Fire tag.` / `You are resistant to Fire attacks.`
  const tagDefMatch =
    /^You are (immune|resistant|vulnerable) to (?:attacks (?:with|from) the )?([A-Za-z]+)(?: tag| attacks)?\.?$/i.exec(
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
  return ARCHETYPE_PASSIVE_TABLE[name.trim().toLowerCase()];
}
