import { describe, expect, it } from 'vitest';
import { createCharacterSheet } from '@src/character_sheet/current_character_sheet';
import { parseBuildSpec } from './build_validator';
import {
  DEFAULT_STOCK_BUILD_LEVEL,
  generateStockBuildSpecs,
  STOCK_CLASS_ARCHETYPES,
} from './creature_to_build_spec';
import { loadRawBuild } from './build_loader';

describe('generateStockBuildSpecs', () => {
  it('generates all 11 standard stock classes at default level 11 without sheetSnapshot', () => {
    const specs = generateStockBuildSpecs();
    const expectedClasses = Object.keys(STOCK_CLASS_ARCHETYPES).sort();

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
});
