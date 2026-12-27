import { beforeEach, describe, expect, it } from 'vitest';
import type { CharacterBuildSpec } from '@src/builds/build_spec_types';
import {
  clearAllCharacterSheets,
  createCharacterSheet,
} from '@src/character_sheet/current_character_sheet';

beforeEach(() => {
  clearAllCharacterSheets();
});

function exportSpec(sheet: ReturnType<typeof createCharacterSheet>): CharacterBuildSpec {
  sheet.clickButton('export_build');
  const rawJson = sheet.getPropertyValue('build_spec_json');
  expect(typeof rawJson).toBe('string');
  return JSON.parse(String(rawJson)) as CharacterBuildSpec;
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
      repeating_passiveabilities_0_active_ability0_name: 'Iron Will',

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
        rowId: '0',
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
        rowId: '0',
        isActive: true,
        name: 'Sunblade',
        stats: [{ statistic: 'accuracy', value: 1 }],
        resistant: 'radiant',
      },
      {
        section: 'temporary',
        rowId: '0',
        isActive: false,
        name: 'Stunned',
        stats: [{ statistic: 'reflex', value: -2 }],
      },
      {
        section: 'temporary',
        rowId: '1',
        isActive: true,
        name: 'Blessed',
        stats: [{ statistic: 'mental', value: 1 }],
        vulnerable: 'necrotic',
      },
      {
        section: 'permanent',
        rowId: '0',
        isActive: true,
        name: 'Dwarven Blood',
        stats: [{ statistic: 'fortitude', value: 2 }],
        immune: 'poison',
        attackHeader: 'Vs Goblinoids',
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
});
