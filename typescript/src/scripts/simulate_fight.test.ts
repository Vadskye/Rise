import * as path from 'node:path';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { StockCharacters } from '@src/character_sheet/stock_characters';
import { loadAllMonsters } from '@src/combat/combat_scenario';
import { formatCompileSummary, resolveSideSnapshot } from './simulate_fight';

const BUILDS_DIR = path.resolve(__dirname, '../../data/builds');

let stock: StockCharacters;

beforeAll(() => {
  loadAllMonsters();
});

beforeEach(() => {
  stock = new StockCharacters();
  stock.addAllCharacters();
});

describe('formatCompileSummary', () => {
  it('omits parenthetical when there are 0 escape hatches', () => {
    expect(
      formatCompileSummary({
        compiledActions: 5,
        fallbackActions: 1,
        droppedActions: 0,
        escapeHatchUnitKeys: [],
        excludedUnitKeys: [],
      }),
    ).toBe('Compiler: 5 compiled, 1 fallback, 0 dropped');
  });

  it('uses singular for 1 escape hatch and plural for 2+', () => {
    expect(
      formatCompileSummary({
        compiledActions: 6,
        fallbackActions: 1,
        droppedActions: 0,
        escapeHatchUnitKeys: ['spell:delayed fireball'],
        excludedUnitKeys: [],
      }),
    ).toBe('Compiler: 6 compiled, 1 fallback, 0 dropped (1 escape hatch)');

    expect(
      formatCompileSummary({
        compiledActions: 7,
        fallbackActions: 0,
        droppedActions: 2,
        escapeHatchUnitKeys: ['spell:delayed fireball', 'maneuver:two-weapon rend'],
        excludedUnitKeys: [],
      }),
    ).toBe('Compiler: 7 compiled, 0 fallback, 2 dropped (2 escape hatches)');
  });
});

describe('resolveSideSnapshot', () => {
  it('compiles stock character by default with compileSummary and 0 PARITY_MISMATCH warnings', () => {
    const side = resolveSideSnapshot({
      sideLabel: 'Team 1',
      teamName: 'Fighter 11',
      stock,
      legacy: false,
    });

    expect(side.displayName).toBe('Fighter 11');
    expect(side.loaded?.compileSummary).toBeDefined();
    expect(side.loaded?.diagnostics.filter((d) => d.code === 'PARITY_MISMATCH')).toEqual([]);
    expect(side.isMonster).toBeUndefined();
  });

  it('returns loaded: undefined for stock character when legacy: true', () => {
    const side = resolveSideSnapshot({
      sideLabel: 'Team 1',
      teamName: 'Fighter 11',
      stock,
      legacy: true,
    });

    expect(side.displayName).toBe('Fighter 11');
    expect(side.loaded).toBeUndefined();
    expect(side.snapshot.name).toContain('Fighter 11');
  });

  it('returns isMonster: true for monsters and throws on unknown names', () => {
    const side = resolveSideSnapshot({
      sideLabel: 'Team 2',
      teamName: 'Minotaur',
      stock,
      legacy: false,
    });

    expect(side.displayName).toBe('Minotaur');
    expect(side.isMonster).toBe(true);
    expect(side.loaded).toBeUndefined();

    expect(() =>
      resolveSideSnapshot({
        sideLabel: 'Team 2',
        teamName: 'Definitely Not A Creature',
        stock,
        legacy: false,
      }),
    ).toThrow('Could not find character or monster named "Definitely Not A Creature"');
  });

  it('loads --buildN JSON compiled by default and respects legacy: true', () => {
    const buildPath = path.join(BUILDS_DIR, 'outliers', 'buff_stacking_caster.json');

    const compiled = resolveSideSnapshot({
      sideLabel: 'Team 1',
      buildPath,
      stock: null,
      legacy: false,
    });
    expect(compiled.loaded?.compileSummary).toBeDefined();
    expect(compiled.snapshot.actions.some((a) => a.name === 'Arcane Surge')).toBe(true);

    const legacy = resolveSideSnapshot({
      sideLabel: 'Team 1',
      buildPath,
      stock: null,
      legacy: true,
    });
    expect(legacy.loaded?.compileSummary).toBeUndefined();
    expect(legacy.snapshot.actions.some((a) => a.name === 'Arcane Surge')).toBe(false);
  });
});
