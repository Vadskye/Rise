import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadBuildSpec } from './build_loader';
import type { BuildDiagnostic } from './build_spec_types';

const BUILDS_DIR = path.resolve(__dirname, '../../data/builds');

const STOCK_BUILD_FILES = [
  'stock_fighter_11.json',
  'stock_rogue_11.json',
  'stock_cleric_11.json',
  'stock_wizard_11.json',
] as const;

const OUTLIER_BUILD_FILES = [
  'outlier_crit_explosion_striker.json',
  'outlier_dual_strike_stacker.json',
  'outlier_buff_stacking_caster.json',
  'outlier_stamina_burst.json',
] as const;

const ALLOWED_OUTLIER_WARNING_CODES = new Set<BuildDiagnostic['code']>([
  'UNCOMPILED_FEAT',
  'FEAT_PREREQUISITE_UNPARSED',
]);

function readBuildJson(filename: string): unknown {
  const fullPath = path.join(BUILDS_DIR, filename);
  return JSON.parse(fs.readFileSync(fullPath, 'utf8'));
}

describe('starter benchmark build library', () => {
  it('contains all 8 starter build JSON files in typescript/data/builds/', () => {
    const files = fs
      .readdirSync(BUILDS_DIR)
      .filter((name) => name.endsWith('.json'))
      .sort();
    const expected = [...STOCK_BUILD_FILES, ...OUTLIER_BUILD_FILES].sort();
    expect(files).toEqual(expected);
  });

  describe('stock level-11 baselines', () => {
    for (const filename of STOCK_BUILD_FILES) {
      it(`${filename} loads with 0 errors, 0 warnings, and 0 parity diffs`, () => {
        const raw = readBuildJson(filename);
        const loaded = loadBuildSpec(raw, { strict: true, teamName: filename });

        expect(loaded.diagnostics).toEqual([]);
        expect(loaded.parityDiffs).toEqual([]);
        expect(loaded.snapshot.level).toBe(11);
      });
    }
  });

  describe('authored level-11 outlier benchmarks', () => {
    for (const filename of OUTLIER_BUILD_FILES) {
      it(`${filename} loads with 0 errors, 0 parity diffs, only feat warnings, and an active attack`, () => {
        const raw = readBuildJson(filename);
        const loaded = loadBuildSpec(raw, { throwOnError: false, teamName: filename });

        const errors = loaded.diagnostics.filter((d) => d.severity === 'error');
        expect(errors).toEqual([]);

        const unexpectedWarnings = loaded.diagnostics.filter(
          (d) => d.severity === 'warning' && !ALLOWED_OUTLIER_WARNING_CODES.has(d.code),
        );
        expect(unexpectedWarnings).toEqual([]);
        expect(loaded.parityDiffs).toEqual([]);

        // Verify legal archetype rank bounds for level 11 (sum <= 11, each <= ceil(11/3) = 4)
        const rankSum = loaded.spec.archetypes.reduce((sum, entry) => sum + entry.rank, 0);
        expect(rankSum).toBeLessThanOrEqual(11);
        for (const entry of loaded.spec.archetypes) {
          expect(entry.rank).toBeLessThanOrEqual(Math.ceil(11 / 3));
        }

        // At least one compiled active attack action beyond default fallback attacks
        const nonDefaultAttacks = loaded.snapshot.actions.filter(
          (action) => action.sourceKind !== 'default' && action.sourceKind !== 'elite_default',
        );
        expect(nonDefaultAttacks.length).toBeGreaterThanOrEqual(1);
      });
    }
  });
});
