import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Worker } from 'node:worker_threads';
import { classifyOutliers } from './analysis';
import { runSnapshotCell } from './cell_runner';
import { collectBenchmarkCellJobs } from './encounters';
import {
  DEFAULT_OUTLIER_THRESHOLDS,
  type BenchmarkCellResult,
  type BenchmarkOptions,
  type BenchmarkReport,
  type OutlierThresholds,
  type ParallelBenchmarkOptions,
  type SnapshotCellJob,
} from './types';

interface PreparedBenchmarkRun {
  options: BenchmarkOptions;
  iterations: number;
  verbose: boolean;
  thresholds: OutlierThresholds;
  startMs: number;
  warnings: string[];
  jobs: SnapshotCellJob[];
}

function prepareBenchmarkRun(options: BenchmarkOptions): PreparedBenchmarkRun {
  const iterations = options.iterations ?? 200;
  if (!Number.isInteger(iterations) || iterations <= 0) {
    throw new Error(`iterations must be a positive integer (received ${iterations}).`);
  }

  const verbose = options.verbose ?? false;
  const thresholds: OutlierThresholds = {
    ...DEFAULT_OUTLIER_THRESHOLDS,
    ...options.thresholds,
  };

  const startMs = Date.now();
  const warnings: string[] = [];
  const jobs = collectBenchmarkCellJobs({
    levels: options.levels,
    buildGroups: options.buildGroups,
    componentSelections: options.componentSelections,
    encounter: options.encounter,
    monsterRoles: options.monsterRoles,
    combatState: options.combatState,
    passiveOnly: options.passiveOnly,
    iterations,
    seed: options.seed,
    verbose,
    warnings,
  });

  return {
    options,
    iterations,
    verbose,
    thresholds,
    startMs,
    warnings,
    jobs,
  };
}

function finalizeBenchmarkReport(
  prepared: PreparedBenchmarkRun,
  rawCells: readonly BenchmarkCellResult[],
): BenchmarkReport {
  const cells = classifyOutliers(rawCells, prepared.thresholds);
  const outliers = cells.filter((c) => c.flags.length > 0);
  const durationMs = Date.now() - prepared.startMs;

  return {
    seed: prepared.options.seed,
    iterations: prepared.iterations,
    buildGroups: prepared.options.buildGroups,
    levels: prepared.options.levels,
    encounter: prepared.options.encounter,
    monsterRoles: prepared.options.monsterRoles,
    combatState: prepared.options.combatState,
    passiveOnly: prepared.options.passiveOnly,
    thresholds: prepared.thresholds,
    durationMs,
    warnings: prepared.warnings,
    cells,
    outliers,
  };
}

/**
 * Runs the combat benchmark against StockMonsters across requested levels,
 * build groups, and/or component selections.
 * When `monsterRoles` is omitted, each entry faces random stock characters
 * (`average_stock`) and a standard 4-role monster party (`std_monsters`) with
 * both sides randomized to 1-4 combatants per fight, plus a single elite leader (4v1).
 */
export function runBenchmark(options: BenchmarkOptions): BenchmarkReport {
  const prepared = prepareBenchmarkRun(options);
  const rawCells = prepared.jobs.map((job) => runSnapshotCell(job));
  return finalizeBenchmarkReport(prepared, rawCells);
}

function resolveDefaultWorkerCount(jobCount: number, verbose: boolean): number {
  if (verbose || jobCount <= 1) {
    return 1;
  }
  const cpuCount =
    typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length;
  return Math.max(1, Math.min(cpuCount - 1, jobCount, 8));
}

async function runJobsInWorkerPool(
  jobs: readonly SnapshotCellJob[],
  workerCount: number,
  workerScriptPath: string,
): Promise<BenchmarkCellResult[]> {
  const results = new Array<BenchmarkCellResult>(jobs.length);
  let nextIndex = 0;
  let completed = 0;
  let settled = false;

  const workers: Worker[] = [];
  for (let i = 0; i < workerCount; i++) {
    workers.push(new Worker(workerScriptPath));
  }

  try {
    await new Promise<void>((resolve, reject) => {
      const dispatchNext = (worker: Worker) => {
        if (settled) {
          return;
        }
        if (nextIndex >= jobs.length) {
          worker.postMessage({ shutdown: true });
          return;
        }
        const index = nextIndex++;
        worker.postMessage({ index, job: jobs[index] });
      };

      for (const worker of workers) {
        worker.on(
          'message',
          (msg: { index: number; result?: BenchmarkCellResult; error?: string }) => {
            if (settled) {
              return;
            }
            if (msg.error !== undefined) {
              settled = true;
              reject(new Error(`Cell worker failed for job ${msg.index}: ${msg.error}`));
              return;
            }
            results[msg.index] = msg.result!;
            completed += 1;
            if (completed === jobs.length) {
              settled = true;
              worker.postMessage({ shutdown: true });
              resolve();
              return;
            }
            dispatchNext(worker);
          },
        );
        worker.on('error', (err) => {
          if (!settled) {
            settled = true;
            reject(err);
          }
        });
        worker.on('exit', (code) => {
          if (!settled && code !== 0) {
            settled = true;
            reject(new Error(`Cell worker exited unexpectedly with code ${code}`));
          }
        });
        dispatchNext(worker);
      }
    });
  } finally {
    await Promise.allSettled(workers.map((w) => w.terminate()));
  }

  return results;
}

/**
 * Runs the combat benchmark with cell-level `worker_threads` parallelism
 * when running compiled JS (`cell_worker.js` exists next to this module).
 * Falls back cleanly to sequential execution when `workers <= 1`, `jobs.length <= 1`,
 * `verbose === true`, or when executing directly from TypeScript source via `tsx`.
 */
export async function runBenchmarkParallel(
  options: ParallelBenchmarkOptions,
): Promise<BenchmarkReport> {
  const prepared = prepareBenchmarkRun(options);

  const workerScriptPath = path.resolve(__dirname, 'cell_worker.js');
  const requestedWorkers =
    options.workers !== undefined
      ? Math.max(1, Math.min(Math.floor(options.workers), Math.max(1, prepared.jobs.length)))
      : resolveDefaultWorkerCount(prepared.jobs.length, prepared.verbose);
  const canUseWorkers =
    requestedWorkers > 1 &&
    prepared.jobs.length > 1 &&
    __filename.endsWith('.js') &&
    fs.existsSync(workerScriptPath);

  const rawCells = canUseWorkers
    ? await runJobsInWorkerPool(prepared.jobs, requestedWorkers, workerScriptPath)
    : prepared.jobs.map((job) => runSnapshotCell(job));

  return finalizeBenchmarkReport(prepared, rawCells);
}
