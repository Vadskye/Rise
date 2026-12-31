import { describe, expect, it } from 'vitest';
import { createCharacterSheet } from '@src/character_sheet/current_character_sheet';
import { StockCharacters } from '@src/character_sheet/stock_characters';
import { parseBuildSpec } from './build_validator';
import {
  DEFAULT_STOCK_BUILD_LEVEL,
  generateStockBuildSpecs,
  STOCK_CLASSES,
  stockCharacterToBuildSpec,
} from './creature_to_build_spec';
import { loadRawBuild } from './build_loader';

describe('generateStockBuildSpecs', () => {
  it('generates all 11 standard stock classes at default level 11 without sheetSnapshot', () => {
    const specs = generateStockBuildSpecs();
    const expectedClasses = [...STOCK_CLASSES].sort();

    expect(specs).toHaveLength(11);
    expect(specs.map((s) => s.identity.baseClass)).toEqual(expectedClasses);

    for (const spec of specs) {
      expect(spec.identity.level).toBe(DEFAULT_STOCK_BUILD_LEVEL);
      expect(spec.source).toBe('stock');
      expect(spec.sheetSnapshot).toBeUndefined();

      const parsed = parseBuildSpec(spec);
      expect(parsed.diagnostics, `${spec.name} parse diagnostics`).toEqual([]);

      const loaded = loadRawBuild(spec, {
        combatState: 'in_combat',
      });
      expect(loaded.diagnostics, `${spec.name} load diagnostics`).toEqual([]);
    }
  });

  it('supports custom level and class subsets', () => {
    const specs = generateStockBuildSpecs({ classes: ['fighter', 'wizard'], level: 5 });

    expect(specs.map((s) => s.name)).toEqual(['Fighter 5', 'Wizard 5']);
    expect(specs.map((s) => s.identity.level)).toEqual([5, 5]);
    expect(specs.every((s) => s.sheetSnapshot === undefined)).toBe(true);
  });

  it('throws a descriptive error for an unknown stock class', () => {
    expect(() => generateStockBuildSpecs({ classes: ['not_a_class'] })).toThrow(
      /Unknown stock class 'not_a_class'/,
    );
  });

  it('ignores pre-existing global character sheets with matching names', () => {
    const staleSheetName = 'Fighter 5';
    const staleSheet = createCharacterSheet(staleSheetName);
    staleSheet.setProperties({ name: staleSheetName, level: 99 });

    const specs = generateStockBuildSpecs({ classes: ['fighter'], level: 5 });
    expect(specs).toHaveLength(1);
    expect(specs[0].name).toBe('Fighter 5');
    expect(specs[0].identity.level).toBe(5);
  });

  it('reads exact archetypes from StockCharacters creatures, syncing sheet fields and clone()', () => {
    const stock = new StockCharacters();
    stock.addAllCharacters();

    const paladin = stock.getCharacter('Paladin 11')!;
    const expectedArchetypes = [
      { archetype: 'PaladinDivineMagic', rank: 4 },
      { archetype: 'ZealousWarrior', rank: 4 },
      { archetype: 'StalwartGuardian', rank: 3 },
    ];
    expect(paladin.getArchetypes()).toEqual(expectedArchetypes);

    const sheet = paladin.getSheetForTesting();
    expect(sheet.getPropertyValue('archetype_name_0')).toBe('PaladinDivineMagic');
    expect(sheet.getPropertyValue('archetype_rank_0')).toBe(4);
    expect(sheet.getPropertyValue('archetype_name_1')).toBe('ZealousWarrior');
    expect(sheet.getPropertyValue('archetype_rank_1')).toBe(4);
    expect(sheet.getPropertyValue('archetype_name_2')).toBe('StalwartGuardian');
    expect(sheet.getPropertyValue('archetype_rank_2')).toBe(3);

    const spec = stockCharacterToBuildSpec(stock, 'Paladin 11', {
      includeSheetSnapshot: false,
      source: 'stock',
    });
    expect(spec.archetypes).toEqual(expectedArchetypes);

    const loaded = loadRawBuild(spec, { combatState: 'in_combat' });
    expect(loaded.snapshot.actions.some((action) => action.name === 'Smite')).toBe(true);
  });

  it('matches creature.getArchetypes() for all 11 stock classes', () => {
    const stock = new StockCharacters();
    stock.addAllCharacters();

    const specs = generateStockBuildSpecs({ level: 11, stock });
    for (const spec of specs) {
      const creature = stock.getCharacter(spec.name)!;
      expect(spec.archetypes, `${spec.name} archetypes`).toEqual(creature.getArchetypes());
    }
  });
});
