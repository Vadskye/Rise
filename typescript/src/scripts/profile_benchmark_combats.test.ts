import { describe, expect, it } from 'vitest';
import type { BalanceCellResult, BalanceMatrixReport } from './balance_diagnostics';
import {
  BenchmarkBaselineSnapshot,
  compareBenchmarkReports,
  formatBenchmarkComparison,
} from './profile_benchmark_combats';
import { emptyDprAttribution } from '@src/combat/combat_scenario';
import { DEFAULT_OUTLIER_THRESHOLDS } from './balance_diagnostics';

function makeCell(overrides: Partial<BalanceCellResult> = {}): BalanceCellResult {
  return {
    buildName: 'Stock Party',
    kind: 'stock_party',
    baseClass: 'fighter',
    level: 5,
    encounter: 'std_monsters',
    enemyLabel: 'Std Monsters',
    iterations: 200,
    seed: 42,
    winRate: 0.75,
    drawRate: 0.0,
    avgHpPercentRemaining: 50,
    avgVitalWounds: 0.2,
    turns: { min: 2, median: 5, p90: 8, max: 12, average: 5.25 },
    dpr: { ...emptyDprAttribution(), totalDamage: 42.5 },
    damageVariance: {
      turns: 200,
      mean: 42.5,
      stdDev: 10,
      cvPct: 23.5,
    },
    topAbilities: [],
    flags: [],
    ...overrides,
  };
}

function makeSnapshot(
  cells: BalanceCellResult[],
  durationMs = 1000,
  totalTurns = 1000,
): BenchmarkBaselineSnapshot {
  const report: BalanceMatrixReport = {
    cells,
    durationMs,
    iterations: 200,
    outliers: [],
    seed: 42,
    thresholds: DEFAULT_OUTLIER_THRESHOLDS,
    useCompiler: true,
    warnings: [],
  };
  return {
    seed: 42,
    iterations: 200,
    buildGroups: ['stock'],
    durationMs,
    totalCombats: cells.reduce((sum, c) => sum + c.iterations, 0),
    totalTurns,
    report,
  };
}

describe('compareBenchmarkReports', () => {
  it('returns ok=true with 0 diffs for identical snapshots', () => {
    const base = makeSnapshot([makeCell()], 2000, 1000);
    const cur = makeSnapshot([makeCell()], 500, 1000);

    const cmp = compareBenchmarkReports(base, cur);

    expect(cmp.ok).toBe(true);
    expect(cmp.diffs).toHaveLength(0);
    expect(cmp.speedupFactor).toBeCloseTo(4.0, 4);
    expect(cmp.baselineMsPerTurn).toBeCloseTo(2.0, 4);
    expect(cmp.currentMsPerTurn).toBeCloseTo(0.5, 4);
  });

  it('detects missing and added cells', () => {
    const base = makeSnapshot([makeCell({ buildName: 'A' })]);
    const cur = makeSnapshot([makeCell({ buildName: 'B' })]);

    const cmp = compareBenchmarkReports(base, cur);

    expect(cmp.ok).toBe(false);
    expect(cmp.diffs).toHaveLength(2);
    expect(cmp.diffs.some((d) => d.kind === 'missing' && d.key.startsWith('A::'))).toBe(true);
    expect(cmp.diffs.some((d) => d.kind === 'added' && d.key.startsWith('B::'))).toBe(true);
  });

  it('flags winRate, avgTurns, and dpr outside default tolerances', () => {
    const base = makeSnapshot([makeCell()]);
    const cur = makeSnapshot([
      makeCell({
        winRate: 0.755, // +0.5 pp > 0
        turns: { min: 2, median: 5, p90: 8, max: 12, average: 5.26 }, // +0.01 > 0.005
        dpr: { ...emptyDprAttribution(), totalDamage: 42.52 }, // +0.02 > 0.01
      }),
    ]);

    const cmp = compareBenchmarkReports(base, cur);

    expect(cmp.ok).toBe(false);
    const fields = cmp.diffs.map((d) => d.field);
    expect(fields).toContain('winRatePp');
    expect(fields).toContain('avgTurns');
    expect(fields).toContain('dpr');
  });

  it('accepts avgTurns and dpr drift within tolerance', () => {
    const base = makeSnapshot([makeCell()]);
    const cur = makeSnapshot([
      makeCell({
        turns: { min: 2, median: 5, p90: 8, max: 12, average: 5.254 }, // +0.004 <= 0.005
        dpr: { ...emptyDprAttribution(), totalDamage: 42.509 }, // +0.009 <= 0.01
        damageVariance: {
          turns: 200,
          mean: 42.5,
          stdDev: 10,
          cvPct: 23.9, // +0.4 <= 0.5
        },
      }),
    ]);

    const cmp = compareBenchmarkReports(base, cur);

    expect(cmp.ok).toBe(true);
    expect(cmp.diffs).toHaveLength(0);
  });

  it('formats comparison summary for passing and failing results', () => {
    const okCmp = compareBenchmarkReports(
      makeSnapshot([makeCell()], 1000),
      makeSnapshot([makeCell()], 250),
    );
    const okText = formatBenchmarkComparison(okCmp);
    expect(okText).toContain('Timing: 1000ms -> 250ms (4.00x)');
    expect(okText).toContain('Parity: OK');

    const failCmp = compareBenchmarkReports(
      makeSnapshot([makeCell({ winRate: 0.5 })]),
      makeSnapshot([makeCell({ winRate: 0.6 })]),
    );
    const failText = formatBenchmarkComparison(failCmp);
    expect(failText).toContain('Parity: FAIL (1 diff(s))');
    expect(failText).toContain('winRatePp');
  });
});
