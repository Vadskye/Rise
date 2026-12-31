import { beforeEach, describe, expect, it } from 'vitest';
import type { RawBuildDraft } from '@src/builds/build_spec_types';
import {
  clearAllCharacterSheets,
  createCharacterSheet,
} from '@src/character_sheet/current_character_sheet';
import { RepeatingSection } from '@src/character_sheet/repeating_section/repeating_section';
import type { SimpleValue } from '@src/character_sheet/sheet_worker';

beforeEach(() => {
  clearAllCharacterSheets();
});

function exportSpec(sheet: ReturnType<typeof createCharacterSheet>): RawBuildDraft {
  sheet.clickButton('export_build');
  const rawJson = sheet.getPropertyValue('build_spec_json');
  expect(typeof rawJson).toBe('string');
  return JSON.parse(String(rawJson)) as RawBuildDraft;
}

describe('handleBuildExport (clicked:export_build)', () => {
  it('exports identity, attributes, scaling, archetypes, feats, equipment, abilities, and derived stats', () => {
    const sheet = createCharacterSheet('export_full_test');

    sheet.setProperties({
      character_name: 'Kaelen Vance',
      base_class: 'warrior',
      species: 'Human',
      alignment: 'Lawful Good',
      creature_origin: 'natural',
      level: 5,
      size: 'medium',
      monster_type: 'elite',

      strength_at_creation: 12,
      dexterity_at_creation: 10,
      constitution_at_creation: 11,
      intelligence_at_creation: 8,
      perception_at_creation: 9,
      willpower_at_creation: 10,

      strength_level_scaling: 2,
      constitution_level_scaling: 1,
      dexterity_level_scaling: 0,

      archetype_name_0: 'Weapon Master',
      archetype_rank_0: 2,
      archetype_name_1: '',
      archetype_rank_1: 1,
      archetype_name_2: 'Defender',
      archetype_rank_2: 1,

      body_armor_name: 'chainmail',
      shield_name: 'heater',
      weapon_0_name: 'longsword',
      weapon_1_name: '',
      weapon_2_name: 'dagger',

      repeating_feats_0_feat_name: 'Toughness',
      repeating_feats_1_feat_name: 'Power Attack',
      repeating_feats_2_feat_name: '',

      repeating_strikeattacks_0_attack_name: 'Mighty Strike',
      repeating_otherdamagingattacks_0_attack_name: 'Shield Bash',
      repeating_nondamagingattacks_0_attack_name: 'Hamstring',
      repeating_abilities_0_active_ability0_name: 'Second Wind',
      repeating_passiveabilities_0_ability_name: 'Iron Will',

      hit_points_max: 64,
      injury_point: 16,
      maximum_stamina: 8,
      attunement_points: 4,
      armor_defense: 15,
      brawn: 14,
      fortitude: 13,
      reflex: 12,
      mental: 11,
      accuracy: 6,
      brawling_accuracy: 5,
      accuracy_with_strikes: 2,
      mundane_power: 4,
      magical_power: 0,
      speed: 30,
      vital_rolls: 3,
      weapon_dice_increment: 1,
      durability: 2,

      attack_die: '2d10',
      check_die: '1d20',
    });

    const spec = exportSpec(sheet);

    expect(spec.schemaVersion).toBe(1);
    expect(spec.source).toBe('roll20');
    expect(spec.name).toBe('Kaelen Vance');
    expect(spec.identity).toEqual({
      baseClass: 'warrior',
      species: 'Human',
      level: 5,
      size: 'medium',
      alignment: 'Lawful Good',
      origin: 'natural',
      elite: true,
    });
    expect(spec.baseAttributes).toEqual({
      strength: 12,
      dexterity: 10,
      constitution: 11,
      intelligence: 8,
      perception: 9,
      willpower: 10,
    });
    expect(spec.attributeScaling).toEqual({
      strength: 2,
      constitution: 1,
    });
    expect(spec.archetypes).toEqual([]);
    expect(spec.rawArchetypes).toEqual([
      { field: 'archetype_name_0', rawValue: 'Weapon Master', rank: 2 },
      { field: 'archetype_name_2', rawValue: 'Defender', rank: 1 },
    ]);
    expect(spec.feats).toEqual([{ name: 'Toughness' }, { name: 'Power Attack' }]);
    expect(spec.equipment).toEqual({
      bodyArmor: 'chainmail',
      shield: 'heater',
      weapons: ['longsword', 'dagger'],
    });
    expect(spec.abilities).toEqual({
      maneuvers: [],
      spells: [],
      unmappedRaw: ['Mighty Strike', 'Shield Bash', 'Hamstring', 'Second Wind', 'Iron Will'],
    });
    expect(spec.sheetSnapshot?.attackDie).toBe('2d10');
    expect(spec.sheetSnapshot?.checkDie).toBe('1d20');

    const derivedStatKeys = [
      'hit_points_max',
      'injury_point',
      'maximum_stamina',
      'attunement_points',
      'armor_defense',
      'brawn',
      'fortitude',
      'reflex',
      'mental',
      'accuracy',
      'brawling_accuracy',
      'accuracy_with_strikes',
      'mundane_power',
      'magical_power',
      'speed',
      'vital_rolls',
      'weapon_dice_increment',
      'durability',
    ] as const;
    const expectedDerivedStats = Object.fromEntries(
      derivedStatKeys.map((key) => [key, Number(sheet.getPropertyValue(key))]),
    );
    expect(spec.sheetSnapshot?.derivedStats).toEqual(expectedDerivedStats);
    expect(spec.sheetSnapshot?.derivedStats.hit_points_max).toBeGreaterThan(0);
  });

  it('exports all four modifier sections with accurate active state, legacy name, attuned deep/effect, and skips none stats', () => {
    const sheet = createCharacterSheet('export_modifiers_test');

    sheet.setProperties({
      legacy_item_name: 'Sunblade',

      repeating_permanentmodifiers_0_is_active: '0',
      repeating_permanentmodifiers_0_name: 'Dwarven Blood',
      repeating_permanentmodifiers_0_statistic0: 'fortitude',
      repeating_permanentmodifiers_0_value0: 2,
      repeating_permanentmodifiers_0_statistic1: 'none',
      repeating_permanentmodifiers_0_value1: 99,
      repeating_permanentmodifiers_0_immune: 'poison',
      repeating_permanentmodifiers_0_attack_header: 'Vs Goblinoids',

      repeating_legacymodifiers_0_is_active: '0',
      repeating_legacymodifiers_0_name: 'ignored_row_name',
      repeating_legacymodifiers_0_statistic0: 'accuracy',
      repeating_legacymodifiers_0_value0: 1,
      repeating_legacymodifiers_0_resistant: 'radiant',

      repeating_temporarymodifiers_0_is_active: '0',
      repeating_temporarymodifiers_0_name: 'Stunned',
      repeating_temporarymodifiers_0_statistic0: 'reflex',
      repeating_temporarymodifiers_0_value0: -2,
      repeating_temporarymodifiers_1_is_active: '1',
      repeating_temporarymodifiers_1_name: 'Blessed',
      repeating_temporarymodifiers_1_statistic0: 'mental',
      repeating_temporarymodifiers_1_value0: 1,
      repeating_temporarymodifiers_1_vulnerable: 'necrotic',

      repeating_attunedmodifiers_0_is_active: '1',
      repeating_attunedmodifiers_0_is_deep: '1',
      repeating_attunedmodifiers_0_name: 'Ring of Protection',
      repeating_attunedmodifiers_0_effect: '+1 all defenses',
      repeating_attunedmodifiers_0_statistic0: 'armor_defense',
      repeating_attunedmodifiers_0_value0: 1,
      repeating_attunedmodifiers_0_statistic1: 'NONE',
      repeating_attunedmodifiers_0_value1: 5,
      repeating_attunedmodifiers_0_statistic2: 'reflex',
      repeating_attunedmodifiers_0_value2: 1,
    });

    const spec = exportSpec(sheet);
    const modifiers = spec.sheetSnapshot?.modifiers ?? [];

    expect(modifiers).toEqual([
      {
        section: 'attuned',
        isActive: true,
        isDeep: true,
        name: 'Ring of Protection',
        effect: '+1 all defenses',
        stats: [
          { statistic: 'armor_defense', value: 1 },
          { statistic: 'reflex', value: 1 },
        ],
      },
      {
        section: 'legacy',
        isActive: true,
        name: 'Sunblade',
        stats: [{ statistic: 'accuracy', value: 1 }],
        resistant: 'radiant',
      },
      {
        section: 'temporary',
        isActive: false,
        name: 'Stunned',
        stats: [{ statistic: 'reflex', value: -2 }],
      },
      {
        section: 'temporary',
        isActive: true,
        name: 'Blessed',
        stats: [{ statistic: 'mental', value: 1 }],
        vulnerable: 'necrotic',
      },
      {
        section: 'permanent',
        isActive: true,
        name: 'Dwarven Blood',
        stats: [{ statistic: 'fortitude', value: 2 }],
        immune: 'poison',
        attackHeader: 'Vs Goblinoids',
      },
    ]);
    expect(spec.equipment.attunements).toEqual([
      {
        name: 'Ring of Protection',
        deep: true,
        active: true,
      },
    ]);
  });

  it('exports equipment.attunements for deep/active/inactive rows and skips empty or whitespace names', () => {
    const sheet = createCharacterSheet('export_attunements_test');

    sheet.setProperties({
      repeating_attunedmodifiers_0_name: 'Deep Active Charm',
      repeating_attunedmodifiers_0_is_deep: 'on',
      repeating_attunedmodifiers_0_is_active: '1',

      repeating_attunedmodifiers_1_name: 'Shallow Active Ring',
      repeating_attunedmodifiers_1_is_deep: '0',
      repeating_attunedmodifiers_1_is_active: true,

      repeating_attunedmodifiers_2_name: 'Deep Inactive Amulet',
      repeating_attunedmodifiers_2_is_deep: 1,
      repeating_attunedmodifiers_2_is_active: '0',

      repeating_attunedmodifiers_3_name: 'Shallow Inactive Cloak',
      repeating_attunedmodifiers_3_is_deep: '',
      repeating_attunedmodifiers_3_is_active: false,

      repeating_attunedmodifiers_4_name: '',
      repeating_attunedmodifiers_4_is_deep: '1',
      repeating_attunedmodifiers_4_is_active: '1',

      repeating_attunedmodifiers_5_name: '   ',
      repeating_attunedmodifiers_5_is_deep: '0',
      repeating_attunedmodifiers_5_is_active: '1',
    });

    const spec = exportSpec(sheet);

    expect(spec.equipment.attunements).toEqual([
      { name: 'Deep Active Charm', deep: true, active: true },
      { name: 'Shallow Active Ring', deep: false, active: true },
      { name: 'Deep Inactive Amulet', deep: true, active: false },
      { name: 'Shallow Inactive Cloak', deep: false, active: false },
    ]);
  });

  it('exports calculation page values and explanations including special keys and non-zero knowable concepts', () => {
    const sheet = createCharacterSheet('export_calculations_test');

    sheet.setProperties({
      hit_points_max: 74,
      hit_points_explanation: '+10 (base)  +64 (4 * durability)',
      attunement_points: 4,
      attunement_points_explanation: '-1 (Simple Life pt2)  +5 (harpy)',
      initiative: 2,
      initiative_explanation: '+2 (Quick)',
      horizontal_jump_distance: 35,
      horizontal_jump_distance_explanation:
        '+5 (base speed / 4)  +25 (strength)  +5 (Winged Agility)',
      carrying_strength: 5,
      carrying_strength_explanation: '+5 (strength)',
      push_drag_strength: 8,
      push_drag_strength_explanation: '+3 (push/drag)  +5 (strength)',
      insight_points: 3,
      insight_points_explanation: '+1 (Int)  +1 (Open Mind)  +1 (harpy)',
      trained_skills: 6,
      trained_skills_explanation: '+5 (harpy class skills)  +1 (Int)',
      maneuvers_known: 4,
      maneuvers_known_explanation: '+4 (Primal Warrior)',
      spells_known: 0,
      spells_known_explanation: '',
      ki_manifestations_known: 0,
      ki_manifestations_known_explanation: '+0 (base)',
    });

    const spec = exportSpec(sheet);
    const calcs = spec.sheetSnapshot?.calculations ?? {};

    expect(calcs.hit_points_max).toEqual({
      value: 74,
      explanation: '+10 (base)  +64 (4 * durability)',
    });
    expect(calcs.attunement_points).toEqual({
      value: 4,
      explanation: '-1 (Simple Life pt2)  +5 (harpy)',
    });
    expect(calcs.initiative).toEqual({
      value: 2,
      explanation: '+2 (Quick)',
    });
    expect(calcs.horizontal_jump_distance).toEqual({
      value: 35,
      explanation: '+5 (base speed / 4)  +25 (strength)  +5 (Winged Agility)',
    });
    expect(calcs.carrying_strength).toEqual({
      value: 5,
      explanation: '+5 (strength)',
    });
    expect(calcs.push_drag_strength).toEqual({
      value: 8,
      explanation: '+3 (push/drag)  +5 (strength)',
    });
    expect(calcs.insight_points).toEqual({
      value: 3,
      explanation: '+1 (Int)  +1 (Open Mind)  +1 (harpy)',
    });
    expect(calcs.trained_skills).toEqual({
      value: 6,
      explanation: '+5 (harpy class skills)  +1 (Int)',
    });
    expect(calcs.maneuvers_known).toEqual({
      value: 4,
      explanation: '+4 (Primal Warrior)',
    });
    expect(calcs.spells_known).toBeUndefined();
    expect(calcs.ki_manifestations_known).toEqual({
      value: 0,
      explanation: '+0 (base)',
    });
  });

  it('exports detailed ability rows across all five repeating ability sections and skips blank rows', () => {
    const sheet = createCharacterSheet('export_ability_rows_test');

    // Seed repeating sections silently so we test exact exported raw/calculated fields
    // without triggering unrelated Roll20-only generic repeating-attr listeners in the local shim.
    const seedSection = (section: string, props: Record<string, SimpleValue>) => {
      const source = new RepeatingSection(section);
      for (const [key, value] of Object.entries(props)) {
        source.setProperty(key, value);
      }
      sheet.getRepeatingSection(section).copyStateFrom(source);
    };

    sheet.setProperties({
      weapon_0_name: 'Talons',
      weapon_1_name: 'Javelin',
    });

    seedSection('strikeattacks', {
      repeating_strikeattacks_0_attack_name: 'Ground Slam',
      repeating_strikeattacks_0_attack_accuracy: -1,
      repeating_strikeattacks_0_attack_defense: 'Armor',
      repeating_strikeattacks_0_attack_extra_damage: '1d6',
      repeating_strikeattacks_0_weapon_damage_multiplier: '2',
      repeating_strikeattacks_0_damage_multiplier: '2',
      repeating_strikeattacks_0_is_magical: '1',
      repeating_strikeattacks_0_is_targeted: '1',
      repeating_strikeattacks_0_attack_effect: 'Hits everything in a cone.',
      repeating_strikeattacks_0_weapon_0_exists_local: '1',
      repeating_strikeattacks_0_weapon_0_total_accuracy: '+10',
      repeating_strikeattacks_0_weapon_0_total_damage: '4d6+11',
      repeating_strikeattacks_0_weapon_1_exists_local: '0',
      repeating_strikeattacks_0_weapon_1_total_accuracy: '',
      repeating_strikeattacks_0_weapon_1_total_damage: '',
      repeating_strikeattacks_1_attack_name: '',
      repeating_strikeattacks_1_attack_effect: '',
    });

    seedSection('otherdamagingattacks', {
      repeating_otherdamagingattacks_0_attack_name: 'Arcane Bolt',
      repeating_otherdamagingattacks_0_attack_accuracy: 2,
      repeating_otherdamagingattacks_0_attack_defense: 'Reflex',
      repeating_otherdamagingattacks_0_attack_damage_dice: '2d8',
      repeating_otherdamagingattacks_0_tags: 'Ranged, Force',
      repeating_otherdamagingattacks_0_is_targeted: '1',
      repeating_otherdamagingattacks_0_attack_effect: 'Deals force damage.',
      repeating_otherdamagingattacks_0_calculated_accuracy: '+9',
      repeating_otherdamagingattacks_0_calculated_dice_pool: '2d8+5',
    });

    seedSection('nondamagingattacks', {
      repeating_nondamagingattacks_0_attack_name: 'Luring Song',
      repeating_nondamagingattacks_0_attack_accuracy: 0,
      repeating_nondamagingattacks_0_attack_defense: 'Mental',
      repeating_nondamagingattacks_0_tags: 'Sonic',
      repeating_nondamagingattacks_0_is_targeted: '0',
      repeating_nondamagingattacks_0_attack_effect: 'Pulls target closer.',
      repeating_nondamagingattacks_0_calculated_accuracy: '+7',
    });

    seedSection('abilities', {
      repeating_abilities_0_active_ability0_name: 'Rage',
      repeating_abilities_0_dice_pool: '1d6',
      repeating_abilities_0_is_magical: '0',
      repeating_abilities_0_is_targeted: '0',
      repeating_abilities_0_tags: 'Stance',
      repeating_abilities_0_active_ability0_effect: 'Gain +2 accuracy and -2 armor/reflex.',
      repeating_abilities_0_calculated_dice_pool: '1d6+5',
    });

    seedSection('passiveabilities', {
      repeating_passiveabilities_0_ability_name: 'Sharp Talons',
      repeating_passiveabilities_0_ability_effects: 'Talons deal increased damage.',
      repeating_passiveabilities_0_is_magical: '1',
    });

    const spec = exportSpec(sheet);

    expect(spec.abilities.unmappedRaw).toEqual([
      'Ground Slam',
      'Arcane Bolt',
      'Luring Song',
      'Rage',
      'Sharp Talons',
    ]);
    expect(spec.sheetSnapshot?.abilityRows).toEqual([
      {
        section: 'strikeattacks',
        name: 'Ground Slam',
        effect: 'Hits everything in a cone.',
        attackAccuracy: -1,
        attackDefense: 'Armor',
        attackExtraDamage: '1d6',
        weaponDamageMultiplier: '2',
        damageMultiplier: '2',
        isMagical: true,
        isTargeted: true,
        weaponResults: [
          {
            slot: 0,
            name: 'Talons',
            totalAccuracy: '+10',
            totalDamage: '4d6+11',
          },
        ],
      },
      {
        section: 'otherdamagingattacks',
        name: 'Arcane Bolt',
        effect: 'Deals force damage.',
        attackAccuracy: 2,
        attackDefense: 'Reflex',
        attackDamageDice: '2d8',
        tags: 'Ranged, Force',
        isTargeted: true,
        calculatedAccuracy: '+9',
        calculatedDicePool: '2d8+5',
      },
      {
        section: 'nondamagingattacks',
        name: 'Luring Song',
        effect: 'Pulls target closer.',
        attackDefense: 'Mental',
        tags: 'Sonic',
        calculatedAccuracy: '+7',
      },
      {
        section: 'abilities',
        name: 'Rage',
        effect: 'Gain +2 accuracy and -2 armor/reflex.',
        dicePool: '1d6',
        tags: 'Stance',
        calculatedDicePool: '1d6+5',
      },
      {
        section: 'passiveabilities',
        name: 'Sharp Talons',
        effect: 'Talons deal increased damage.',
        isMagical: true,
      },
    ]);
  });

  it('exports valid empty-sheet JSON without throwing', () => {
    const sheet = createCharacterSheet('export_empty_test');

    const spec = exportSpec(sheet);

    expect(spec.schemaVersion).toBe(1);
    expect(spec.source).toBe('roll20');
    expect(spec.name).toBe('');
    expect(spec.identity).toEqual({
      baseClass: '',
      level: 1,
      size: 'medium',
    });
    expect(spec.baseAttributes).toEqual({
      strength: 0,
      dexterity: 0,
      constitution: 0,
      intelligence: 0,
      perception: 0,
      willpower: 0,
    });
    expect(spec.attributeScaling).toEqual({});
    expect(spec.rawArchetypes).toEqual([]);
    expect(spec.feats).toEqual([]);
    expect(spec.equipment).toEqual({ weapons: [] });
    expect(spec.abilities).toEqual({
      maneuvers: [],
      spells: [],
      unmappedRaw: [],
    });
    expect(spec.sheetSnapshot).toEqual({
      derivedStats: {},
      modifiers: [],
    });
  });

  it('splits trailing parenthetical subChoice from repeating_feats while omitting subChoice for plain feats', () => {
    const sheet = createCharacterSheet('export_feat_subchoice_test');
    sheet.setProperties({
      repeating_feats_0_feat_name: 'Weapon Focus (heavy pick)',
      repeating_feats_1_feat_name: 'Toughness',
    });

    const spec = exportSpec(sheet);
    expect(spec.feats).toEqual([
      { name: 'Weapon Focus', subChoice: 'heavy pick' },
      { name: 'Toughness' },
    ]);
  });

  it('infers identity.speciesAttributeChoices from permanentmodifiers for valid choice-bearing species only', () => {
    const humanSheet = createCharacterSheet('export_species_human');
    humanSheet.setProperties({
      species: 'Human',
      repeating_permanentmodifiers_0_name: 'human',
      repeating_permanentmodifiers_0_statistic0: 'dexterity',
      repeating_permanentmodifiers_0_value0: 1,
      repeating_permanentmodifiers_0_statistic1: 'strength',
      repeating_permanentmodifiers_0_value1: 1,
    });
    expect(exportSpec(humanSheet).identity.speciesAttributeChoices).toEqual({
      dexterity: 1,
      strength: 1,
    });

    const elfSheet = createCharacterSheet('export_species_elf');
    elfSheet.setProperties({
      species: 'elf',
      repeating_permanentmodifiers_0_name: 'Elf',
      repeating_permanentmodifiers_0_statistic0: 'constitution',
      repeating_permanentmodifiers_0_value0: -1,
      repeating_permanentmodifiers_0_statistic1: 'perception',
      repeating_permanentmodifiers_0_value1: 1,
    });
    expect(exportSpec(elfSheet).identity.speciesAttributeChoices).toEqual({
      perception: 1,
    });

    const mixedSheet = createCharacterSheet('export_species_mixed');
    mixedSheet.setProperties({
      species: 'mixed',
      repeating_permanentmodifiers_0_name: 'Mixed Species',
      repeating_permanentmodifiers_0_statistic0: 'strength',
      repeating_permanentmodifiers_0_value0: 1,
      repeating_permanentmodifiers_0_statistic1: 'intelligence',
      repeating_permanentmodifiers_0_value1: -1,
    });
    expect(exportSpec(mixedSheet).identity.speciesAttributeChoices).toEqual({
      strength: 1,
      intelligence: -1,
    });

    const dwarfSheet = createCharacterSheet('export_species_dwarf');
    dwarfSheet.setProperties({
      species: 'dwarf',
      repeating_permanentmodifiers_0_name: 'Dwarf',
      repeating_permanentmodifiers_0_statistic0: 'constitution',
      repeating_permanentmodifiers_0_value0: 1,
      repeating_permanentmodifiers_1_name: 'Dwarf, cont',
      repeating_permanentmodifiers_1_statistic0: 'willpower',
      repeating_permanentmodifiers_1_value0: 1,
      repeating_permanentmodifiers_1_statistic1: 'dexterity',
      repeating_permanentmodifiers_1_value1: -1,
    });
    expect(exportSpec(dwarfSheet).identity.speciesAttributeChoices).toBeUndefined();

    const malformedHumanSheet = createCharacterSheet('export_species_malformed');
    malformedHumanSheet.setProperties({
      species: 'human',
      repeating_permanentmodifiers_0_name: 'Human',
      repeating_permanentmodifiers_0_statistic0: 'dexterity',
      repeating_permanentmodifiers_0_value0: 1,
      repeating_permanentmodifiers_0_statistic1: 'strength',
      repeating_permanentmodifiers_0_value1: 1,
      repeating_permanentmodifiers_0_statistic2: 'constitution',
      repeating_permanentmodifiers_0_value2: 1,
    });
    expect(exportSpec(malformedHumanSheet).identity.speciesAttributeChoices).toBeUndefined();
  });
});
