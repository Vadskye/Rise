import * as fs from 'fs';
import * as inspector from 'inspector';
import * as path from 'path';
import cli from 'commander';
import { runBenchmark } from '@src/combat/benchmark/runner';
import type { BenchmarkCellResult, BenchmarkReport } from '@src/combat/benchmark/types';

export interface BenchmarkBaselineSnapshot {
  readonly seed: number;
  readonly iterations: number;
  readonly buildGroups: readonly string[];
  readonly durationMs: number;
  readonly totalCombats: number;
  readonly totalTurns: number;
  readonly report: BenchmarkReport;
}

export interface CellParityDiff {
  readonly key: string; // `${buildName}::${level}::${encounter}::${monsterRole ?? ''}`
  readonly kind: 'missing' | 'added' | 'mismatch';
  readonly field: string;
  readonly baseline: string;
  readonly current: string;
  readonly delta?: number;
}

export interface BenchmarkComparison {
  readonly baselineDurationMs: number;
  readonly currentDurationMs: number;
  readonly speedupFactor: number;
  readonly baselineMsPerTurn: number;
  readonly currentMsPerTurn: number;
  readonly diffs: CellParityDiff[];
  readonly ok: boolean; // true iff 0 diffs exceeding tolerances
}

export interface BenchmarkComparisonTolerances {
  winRatePp?: number;
  drawRatePp?: number;
  avgTurns?: number;
  dpr?: number;
  cvPct?: number;
}

const DEFAULT_TOLERANCES: Required<BenchmarkComparisonTolerances> = {
  winRatePp: 0,
  drawRatePp: 0,
  avgTurns: 0.005,
  dpr: 0.01,
  cvPct: 0.5,
};

function cellKey(cell: BenchmarkCellResult): string {
  return `${cell.buildName}::${cell.level}::${cell.encounter}::${cell.monsterRole ?? ''}`;
}

export function computeTotals(report: BenchmarkReport): {
  totalCombats: number;
  totalTurns: number;
} {
  let totalCombats = 0;
  let totalTurns = 0;
  for (const cell of report.cells) {
    totalCombats += cell.iterations;
    totalTurns += cell.iterations * cell.turns.average;
  }
  return { totalCombats, totalTurns: Math.round(totalTurns) };
}

export function compareBenchmarkReports(
  baseline: BenchmarkBaselineSnapshot,
  current: BenchmarkBaselineSnapshot,
  tolerances?: BenchmarkComparisonTolerances,
): BenchmarkComparison {
  const tol: Required<BenchmarkComparisonTolerances> = {
    ...DEFAULT_TOLERANCES,
    ...tolerances,
  };

  const baselineMap = new Map<string, BenchmarkCellResult>();
  for (const cell of baseline.report.cells) {
    baselineMap.set(cellKey(cell), cell);
  }

  const currentMap = new Map<string, BenchmarkCellResult>();
  for (const cell of current.report.cells) {
    currentMap.set(cellKey(cell), cell);
  }

  const diffs: CellParityDiff[] = [];

  for (const [key, baseCell] of baselineMap.entries()) {
    const curCell = currentMap.get(key);
    if (!curCell) {
      diffs.push({
        key,
        kind: 'missing',
        field: 'cell',
        baseline: 'present',
        current: 'missing',
      });
      continue;
    }

    const winDeltaPp = Math.abs(curCell.winRate - baseCell.winRate) * 100;
    if (winDeltaPp > tol.winRatePp) {
      diffs.push({
        key,
        kind: 'mismatch',
        field: 'winRatePp',
        baseline: `${(baseCell.winRate * 100).toFixed(2)}%`,
        current: `${(curCell.winRate * 100).toFixed(2)}%`,
        delta: winDeltaPp,
      });
    }

    const drawDeltaPp = Math.abs(curCell.drawRate - baseCell.drawRate) * 100;
    if (drawDeltaPp > tol.drawRatePp) {
      diffs.push({
        key,
        kind: 'mismatch',
        field: 'drawRatePp',
        baseline: `${(baseCell.drawRate * 100).toFixed(2)}%`,
        current: `${(curCell.drawRate * 100).toFixed(2)}%`,
        delta: drawDeltaPp,
      });
    }

    const turnsDelta = Math.abs(curCell.turns.average - baseCell.turns.average);
    if (turnsDelta > tol.avgTurns) {
      diffs.push({
        key,
        kind: 'mismatch',
        field: 'avgTurns',
        baseline: baseCell.turns.average.toFixed(4),
        current: curCell.turns.average.toFixed(4),
        delta: turnsDelta,
      });
    }

    const dprDelta = Math.abs(curCell.dpr.totalDamage - baseCell.dpr.totalDamage);
    if (dprDelta > tol.dpr) {
      diffs.push({
        key,
        kind: 'mismatch',
        field: 'dpr',
        baseline: baseCell.dpr.totalDamage.toFixed(4),
        current: curCell.dpr.totalDamage.toFixed(4),
        delta: dprDelta,
      });
    }

    const baseCv = baseCell.damageVariance?.cvPct;
    const curCv = curCell.damageVariance?.cvPct;
    if (baseCv !== undefined || curCv !== undefined) {
      if (baseCv === undefined || curCv === undefined) {
        diffs.push({
          key,
          kind: 'mismatch',
          field: 'cvPct',
          baseline: baseCv === undefined ? 'undefined' : baseCv.toFixed(2),
          current: curCv === undefined ? 'undefined' : curCv.toFixed(2),
        });
      } else {
        const cvDelta = Math.abs(curCv - baseCv);
        if (cvDelta > tol.cvPct) {
          diffs.push({
            key,
            kind: 'mismatch',
            field: 'cvPct',
            baseline: baseCv.toFixed(2),
            current: curCv.toFixed(2),
            delta: cvDelta,
          });
        }
      }
    }
  }

  for (const key of currentMap.keys()) {
    if (!baselineMap.has(key)) {
      diffs.push({
        key,
        kind: 'added',
        field: 'cell',
        baseline: 'missing',
        current: 'present',
      });
    }
  }

  const speedupFactor =
    current.durationMs > 0 ? baseline.durationMs / current.durationMs : Number.POSITIVE_INFINITY;
  const baselineMsPerTurn = baseline.totalTurns > 0 ? baseline.durationMs / baseline.totalTurns : 0;
  const currentMsPerTurn = current.totalTurns > 0 ? current.durationMs / current.totalTurns : 0;

  return {
    baselineDurationMs: baseline.durationMs,
    currentDurationMs: current.durationMs,
    speedupFactor,
    baselineMsPerTurn,
    currentMsPerTurn,
    diffs,
    ok: diffs.length === 0,
  };
}

export function formatBenchmarkComparison(comparison: BenchmarkComparison): string {
  const lines: string[] = [];
  lines.push(
    `Timing: ${comparison.baselineDurationMs.toFixed(0)}ms -> ${comparison.currentDurationMs.toFixed(0)}ms (${comparison.speedupFactor.toFixed(2)}x)`,
  );
  lines.push(
    `Throughput: ${comparison.baselineMsPerTurn.toFixed(4)}ms/turn -> ${comparison.currentMsPerTurn.toFixed(4)}ms/turn`,
  );
  if (comparison.ok) {
    lines.push('Parity: OK (0 diffs exceeding tolerances)');
  } else {
    lines.push(`Parity: FAIL (${comparison.diffs.length} diff(s))`);
    for (const diff of comparison.diffs) {
      const deltaStr = diff.delta !== undefined ? ` (delta=${diff.delta.toFixed(4)})` : '';
      lines.push(
        `  [${diff.kind}] ${diff.key} ${diff.field}: ${diff.baseline} -> ${diff.current}${deltaStr}`,
      );
    }
  }
  return lines.join('\n');
}

export function saveBaseline(filePath: string, snapshot: BenchmarkBaselineSnapshot): void {
  const resolved = path.resolve(filePath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  fs.writeFileSync(resolved, JSON.stringify(snapshot, null, 2), 'utf8');
}

function loadBaseline(filePath: string): BenchmarkBaselineSnapshot {
  const raw = fs.readFileSync(path.resolve(filePath), 'utf8');
  return JSON.parse(raw) as BenchmarkBaselineSnapshot;
}

function runWithOptionalProfile<T>(outProfile: string | undefined, fn: () => T): T {
  if (!outProfile) {
    return fn();
  }
  const session = new inspector.Session();
  session.connect();
  let result!: T;
  let profileData: inspector.Profiler.Profile | undefined;
  let captureError: Error | undefined;

  session.post('Profiler.enable', (enableErr) => {
    if (enableErr) {
      captureError = enableErr;
      return;
    }
    session.post('Profiler.start', (startErr) => {
      if (startErr) {
        captureError = startErr;
        return;
      }
      try {
        result = fn();
      } finally {
        session.post('Profiler.stop', (stopErr, params) => {
          if (stopErr) {
            captureError = stopErr;
          } else {
            profileData = params.profile;
          }
        });
      }
    });
  });

  session.disconnect();
  if (captureError) {
    throw captureError;
  }
  if (profileData) {
    const resolved = path.resolve(outProfile);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    fs.writeFileSync(resolved, JSON.stringify(profileData), 'utf8');
  }
  return result;
}

async function main() {
  cli
    .option('--save-baseline <path>', 'Save baseline JSON snapshot to file')
    .option('--compare <path>', 'Compare current run against saved baseline JSON')
    .option('--iterations <n>', 'Iterations per combat cell', '200')
    .option('--seed <n>', 'Deterministic RNG seed', '42')
    .option('--build-groups <csv>', 'Comma-separated build groups', 'stock,custom')
    .option('--out-profile <path>', 'Write V8 CPU profile (.cpuprofile) to file')
    .parse(process.argv);

  const iterations = Number(cli.iterations);
  const seed = Number(cli.seed);
  if (!Number.isInteger(iterations) || iterations <= 0) {
    throw new Error(`Invalid --iterations value: "${cli.iterations}". Expected positive integer.`);
  }
  if (!Number.isInteger(seed) || seed <= 0) {
    throw new Error(`Invalid --seed value: "${cli.seed}". Expected positive integer.`);
  }
  const buildGroups = String(cli.buildGroups)
    .split(',')
    .map((g) => g.trim())
    .filter((g) => g.length > 0);

  const report = runWithOptionalProfile(cli.outProfile ? String(cli.outProfile) : undefined, () =>
    runBenchmark({
      iterations,
      seed,
      buildGroups,
    }),
  );

  const { totalCombats, totalTurns } = computeTotals(report);
  const snapshot: BenchmarkBaselineSnapshot = {
    seed,
    iterations,
    buildGroups,
    durationMs: report.durationMs,
    totalCombats,
    totalTurns,
    report,
  };

  console.log(
    `Completed ${report.cells.length} cells, ${totalCombats} combats, ${totalTurns} turns in ${report.durationMs.toFixed(0)}ms`,
  );

  if (cli.saveBaseline) {
    saveBaseline(String(cli.saveBaseline), snapshot);
    console.log(`Saved baseline snapshot to ${cli.saveBaseline}`);
  }

  if (cli.compare) {
    const baseline = loadBaseline(String(cli.compare));
    const comparison = compareBenchmarkReports(baseline, snapshot);
    console.log(formatBenchmarkComparison(comparison));
    if (!comparison.ok) {
      process.exitCode = 1;
    }
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
