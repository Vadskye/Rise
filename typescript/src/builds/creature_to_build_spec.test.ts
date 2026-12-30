import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearAllCharacterSheets,
  createCharacterSheet,
} from '@src/character_sheet/current_character_sheet';
import { StockCharacters } from '@src/character_sheet/stock_characters';
import { buildSnapshotForCreature } from '@src/combat/combat_scenario';
import { loadBuildSpec, loadRawBuild } from './build_loader';
import { normalizeBuildSpec } from './build_normalizer';
import type { BuildDiagnostic, CharacterBuildSpec, NormalizedBuildDraft } from './build_spec_types';
import { parseBuildSpec } from './build_validator';
import { stockCharacterToBuildSpec } from './creature_to_build_spec';

const ALLOWED_COMPILED_STOCK_WARNINGS = new Set<BuildDiagnostic['code']>([
  'PARITY_MISMATCH',
  'COMPILER_ACTION_FALLBACK',
  'COMPILER_ACTION_DROPPED',
]);

const STOCK_CLASSES = [
  'Barbarian',
  'Cleric',
  'Druid',
  'Fighter',
  'Monk',
  'Paladin',
  'Ranger',
  'Rogue',
  'Sorcerer',
  'Votive',
  'Wizard',
] as const;

const TEST_LEVELS = [2, 11, 20] as const;

beforeEach(() => {
  clearAllCharacterSheets();
});

describe('stockCharacterToBuildSpec round-trip parity', () => {
  const cases = STOCK_CLASSES.flatMap((className) =>
    TEST_LEVELS.map((level) => ({ className, level, name: `${className} ${level}` })),
  );

  it.each(cases)(
    '$name validates with 0 errors/warnings and matches Creature snapshot exactly',
    ({ name }) => {
      const stock = new StockCharacters();
      stock.addAllCharacters();

      const originalCreature = stock.getCharacter(name);
      expect(originalCreature).not.toBeNull();
      const originalSnapshot = buildSnapshotForCreature(originalCreature!, 'Party');

      const spec = stockCharacterToBuildSpec(stock, name, {
        includeSheetSnapshot: true,
      });

      const validation = parseBuildSpec(spec);
      expect(validation.diagnostics).toEqual([]);
      expect(validation.spec).not.toBeNull();

      const loaded = loadBuildSpec(spec, { useCompiler: false, strict: true });
      expect(loaded.diagnostics).toEqual([]);
      expect(loaded.parityDiffs).toEqual([]);

      const originalActionNames = originalSnapshot.actions.map((a) => a.name).sort();
      const loadedActionNames = loaded.snapshot.actions.map((a) => a.name).sort();
      expect(loadedActionNames).toEqual(originalActionNames);
    },
  );

  it.each(cases)(
    '$name loads cleanly with default compiler (0 errors, only expected parity/fallback warnings)',
    ({ name }) => {
      const stock = new StockCharacters();
      stock.addAllCharacters();

      const spec = stockCharacterToBuildSpec(stock, name, {
        includeSheetSnapshot: true,
      });

      const loaded = loadBuildSpec(spec, { throwOnError: false });
      expect(loaded.compileSummary).toBeDefined();
      expect(loaded.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
      expect(
        loaded.diagnostics.filter(
          (d) => d.severity === 'warning' && !ALLOWED_COMPILED_STOCK_WARNINGS.has(d.code),
        ),
      ).toEqual([]);
    },
  );
});

describe('Roll20 export -> Node loader round-trip', () => {
  it('resolves display-name archetypes, auto-maps known Roll20 abilities, flags custom free-text, and never double-counts repeating_*modifiers', () => {
    const sheet = createCharacterSheet('roll20_roundtrip_test');
    sheet.setProperties({
      character_name: 'Roll20 Roundtrip Hero',
      base_class: 'fighter',
      species: 'Human',
      alignment: 'lawful neutral',
      creature_origin: 'natural',
      level: 4,
      size: 'medium',

      strength_at_creation: 3,
      constitution_at_creation: 2,
      dexterity_at_creation: 2,
      perception_at_creation: 1,
      intelligence_at_creation: 0,
      willpower_at_creation: 0,

      strength_level_scaling: 2,
      constitution_level_scaling: 2,

      archetype_name_0: 'Martial Mastery',
      archetype_rank_0: 2,
      archetype_name_1: 'Divine Magic',
      archetype_rank_1: 1,

      body_armor_name: 'breastplate',
      shield_name: 'standard shield',
      weapon_0_name: 'broadsword',

      repeating_feats_0_feat_name: 'Arbalist',

      repeating_abilities_0_active_ability0_name: 'Steady Slam',
      repeating_abilities_1_active_ability0_name: 'Custom House Rule',

      repeating_permanentmodifiers_0_is_active: '1',
      repeating_permanentmodifiers_0_name: 'House Boon',
      repeating_permanentmodifiers_0_statistic0: 'accuracy',
      repeating_permanentmodifiers_0_value0: 5,

      repeating_attunedmodifiers_0_is_active: '1',
      repeating_attunedmodifiers_0_is_deep: '0',
      repeating_attunedmodifiers_0_name: 'Amulet of Power',
      repeating_attunedmodifiers_0_statistic0: 'mundane_power',
      repeating_attunedmodifiers_0_value0: 4,
    });

    sheet.clickButton('export_build');
    const rawJson = sheet.getPropertyValue('build_spec_json');
    expect(typeof rawJson).toBe('string');
    const exported = JSON.parse(String(rawJson)) as CharacterBuildSpec;

    const normalized = normalizeBuildSpec(exported) as NormalizedBuildDraft;
    const loaded = loadRawBuild(exported, { throwOnError: false });

    // 'Martial Mastery' resolves to canonical key; 'Divine Magic' is ambiguous for fighter -> unmapped.
    expect(loaded.spec.archetypes).toEqual([{ archetype: 'MartialMastery', rank: 2 }]);
    expect(normalized.unmappedEntries).toEqual([
      { field: 'archetype_name_1', rawValue: 'Divine Magic' },
    ]);

    // Known ability auto-resolved into maneuvers; unknown free-text stays in draft unmappedRaw.
    expect(loaded.spec.abilities.maneuvers).toEqual(['Steady Slam']);
    expect(normalized.abilities.unmappedRaw).toEqual(['Custom House Rule']);

    // Canonical spec returned by loader strips draft-only fields.
    expect('unmappedEntries' in loaded.spec).toBe(false);
    expect('rawArchetypes' in loaded.spec).toBe(false);
    expect('unmappedRaw' in loaded.spec.abilities).toBe(false);

    const unmappedWarnings = loaded.diagnostics.filter((d) => d.code === 'UNMAPPED_ROLL20_ENTRY');
    const unmappedAbilityWarnings = unmappedWarnings.filter((d) =>
      d.path.startsWith('abilities.unmappedRaw'),
    );
    expect(unmappedAbilityWarnings).toHaveLength(1);
    expect(unmappedAbilityWarnings[0].message).toContain('Custom House Rule');

    // Verify repeating_*modifiers are NOT double-counted onto compiled stats.
    const cleanSpec: CharacterBuildSpec = {
      ...exported,
      sheetSnapshot: undefined,
    };
    const cleanLoaded = loadBuildSpec(cleanSpec, { throwOnError: false });
    expect(loaded.snapshot.baseAccuracy).toBe(cleanLoaded.snapshot.baseAccuracy);
    expect(loaded.snapshot.mundanePower).toBe(cleanLoaded.snapshot.mundanePower);

    // Confirm the modifier bonuses actually exist in the exported snapshot for visibility,
    // yet are never added to the compiled combatant stats.
    expect(exported.sheetSnapshot?.modifiers.length).toBeGreaterThanOrEqual(2);
    expect(loaded.snapshot.baseAccuracy).toBeLessThan(Number(sheet.getPropertyValue('accuracy')));
  });
});
