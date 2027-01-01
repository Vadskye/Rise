import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Worker } from 'node:worker_threads';
import type { MatrixSpecEntry } from '@src/builds/components/matrix';
import type { BuildComponentSelection } from '@src/builds/components/types';
import type { RiseBaseClass, RiseMonsterRole } from '@src/character_sheet/rise_data';
import { StockCharacters } from '@src/character_sheet/stock_characters';
import { loadBuildSpec, loadRawBuild, LoadBuildOptions } from '@src/builds/build_loader';
import { readBuildGroup } from '@src/builds/read_build_file';
import type { LoadedBuild } from '@src/builds/build_spec_types';
import {
  DEFAULT_STOCK_BUILD_LEVEL,
  generateStockBuildSpecs,
  stockCharacterToBuildSpec,
} from '@src/builds/creature_to_build_spec';
import { buildSnapshotForCreature } from '@src/combat/combat_scenario';
import { createSeededRng } from '@src/combat/dice';
import { runSnapshotCell, type SnapshotCellJob } from './balance_cell_runner';
export type { SnapshotCellJob };
export { runSnapshotCell };
import type {
  CombatantSnapshot,
  CombatantTurnDamageStats,
  DprAttribution,
  TurnsPercentiles,
} from '@src/combat/combat_types';
import {
  formatStockMonsterName,
  STOCK_MONSTER_ROLES,
  StockMonsters,
} from '@src/monsters/stock_monsters';

export type EncounterKind = 'average_stock' | 'std_monsters' | 'non_elite_squad' | 'solo_elite';

export const ENCOUNTER_KINDS: readonly EncounterKind[] = [
  'average_stock',
  'std_monsters',
  'non_elite_squad',
  'solo_elite',
];

export const STANDARD_MONSTER_PARTY_ROLES: readonly RiseMonsterRole[] = [
  'brute',
  'leader',
  'warrior',
  'sniper',
];

export const DEFAULT_ELITE_ROLE: RiseMonsterRole = 'leader';

export const SQUAD_SIZE = 4;

export interface OutlierThresholds {
  highDprRatio: number; // default 1.5
  severeDprRatio: number; // default 2.0
  fastTtkRatio: number; // default 0.67
}

export const DEFAULT_OUTLIER_THRESHOLDS: OutlierThresholds = {
  highDprRatio: 1.5,
  severeDprRatio: 2.0,
  fastTtkRatio: 0.67,
};

export const DEFAULT_LEVELS: readonly number[] = [2, 5, 8, 11, 14, 17, 20];

export interface BalanceCellResult {
  buildName: string;
  kind: 'stock_party' | 'stock_solo' | 'outlier_solo' | 'matrix_solo';
  baseClass: RiseBaseClass;
  level: number;
  encounter: EncounterKind;
  monsterRole?: RiseMonsterRole;
  enemyLabel: string;
  iterations: number;
  seed: number;
  winRate: number;
  drawRate: number;
  avgHpPercentRemaining: number;
  avgVitalWounds: number;
  turns: TurnsPercentiles & { average: number };
  dpr: DprAttribution;
  damageVariance?: CombatantTurnDamageStats;
  standardActionHitRate?: number;
  topAbilities: Array<{ ability: string; dpr: number; sharePct: number }>;
  standardActions?: Array<{ ability: string; count: number; usagePct: number }>;
  components?: BuildComponentSelection;
  warningCount?: number;
  dprRatioVsBaseline?: number;
  ttkRatioVsBaseline?: number;
  flags: Array<{ kind: 'high_dpr' | 'severe_dpr' | 'fast_kill'; detail: string }>;
}

export interface BalanceMatrixReport {
  buildGroups?: string[];
  cells: BalanceCellResult[];
  durationMs: number;
  encounter?: EncounterKind;
  iterations: number;
  levels?: readonly number[];
  monsterRoles?: readonly RiseMonsterRole[];
  outliers: BalanceCellResult[];
  seed: number;
  thresholds: OutlierThresholds;
  warnings: string[];
}

export interface BalanceMatrixOptions {
  buildGroups?: string[];
  encounter?: EncounterKind;
  iterations?: number;
  levels?: readonly number[];
  matrixSpecs?: readonly MatrixSpecEntry[];
  monsterRoles?: readonly RiseMonsterRole[];
  seed: number;
  thresholds?: Partial<OutlierThresholds>;
  verbose?: boolean;
}

export function parseEncounterKind(value: string): EncounterKind {
  const normalized = value.trim().toLowerCase() as EncounterKind;
  if (ENCOUNTER_KINDS.includes(normalized)) {
    return normalized;
  }
  throw new Error(
    `Invalid --encounter value: "${value}". Expected one of: ${ENCOUNTER_KINDS.join(', ')}.`,
  );
}

export function parseMonsterRoles(value: string): RiseMonsterRole[] {
  const normalized = value.trim().toLowerCase();
  if (normalized === 'all') {
    return [...STOCK_MONSTER_ROLES];
  }
  const match = STOCK_MONSTER_ROLES.find((role) => role === normalized);
  if (match) {
    return [match];
  }
  throw new Error(
    `Invalid --monster-role value: "${value}". Expected one of: all, ${STOCK_MONSTER_ROLES.join(', ')}.`,
  );
}

const PARTY_CLASS_NAMES = ['Cleric', 'Fighter', 'Rogue', 'Wizard'] as const;

let sharedStock: StockCharacters | null = null;
let sharedStockMonsters: StockMonsters | null = null;

function getSharedStock(): StockCharacters {
  if (!sharedStock) {
    sharedStock = new StockCharacters();
    sharedStock.addAllCharacters();
  }
  return sharedStock;
}

function getSharedStockMonsters(): StockMonsters {
  if (!sharedStockMonsters) {
    sharedStockMonsters = new StockMonsters();
    sharedStockMonsters.addAllMonsters();
  }
  return sharedStockMonsters;
}

function slugifyId(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function buildStockMonsterSnapshot(
  stockMonsters: StockMonsters,
  role: RiseMonsterRole,
  level: number,
  elite: boolean,
  teamName: string,
): { name: string; snapshot: CombatantSnapshot } | null {
  const name = formatStockMonsterName(role, level, elite);
  const monster = stockMonsters.getMonster(name);
  if (!monster) {
    return null;
  }
  const snapshot = buildSnapshotForCreature(monster, teamName);
  return {
    name,
    snapshot: {
      ...snapshot,
      id: `monster_${slugifyId(name)}`,
    },
  };
}

/**
 * Rewrites member snapshot IDs with a deterministic suffix so CombatScenario.fromSnapshots()
 * never collides when cloning combatants for average_stock or multi-monster squads.
 */
export function withUniqueMemberIds(
  snapshots: readonly CombatantSnapshot[],
  suffixPrefix: string,
  teamName?: string,
): CombatantSnapshot[] {
  const usedIds = new Set<string>();
  return snapshots.map((snapshot, index) => {
    let id = suffixPrefix.endsWith('_')
      ? `${snapshot.id}${suffixPrefix}${index}`
      : `${snapshot.id}${suffixPrefix}`;
    if (usedIds.has(id)) {
      let disambig = index;
      while (usedIds.has(`${id}_${disambig}`)) {
        disambig += 1;
      }
      id = `${id}_${disambig}`;
    }
    usedIds.add(id);
    return {
      ...snapshot,
      id,
      ...(teamName !== undefined ? { teamName } : {}),
    };
  });
}

function baselineKey(
  baseClass: RiseBaseClass,
  level: number,
  encounter: EncounterKind,
  monsterRole?: RiseMonsterRole,
): string {
  // Include monsterRole so multi-role stock_solo baselines for the same
  // (baseClass, level, encounter) never collide and overwrite each other.
  return `${baseClass}::${level}::${encounter}::${monsterRole ?? ''}`;
}

/**
 * Deterministically flags `outlier_solo` cells against their matching same-class `stock_solo`
 * baseline on DPR ratio and average TTK ratio. Zero baselines are skipped safely.
 */
export function classifyOutliers(
  cells: readonly BalanceCellResult[],
  thresholds: Partial<OutlierThresholds> = {},
): BalanceCellResult[] {
  const resolved: OutlierThresholds = {
    ...DEFAULT_OUTLIER_THRESHOLDS,
    ...thresholds,
  };

  const baselineByKey = new Map<string, BalanceCellResult>();
  for (const cell of cells) {
    if (cell.kind === 'stock_solo') {
      baselineByKey.set(
        baselineKey(cell.baseClass, cell.level, cell.encounter, cell.monsterRole),
        cell,
      );
    }
  }

  return cells.map((cell) => {
    if (cell.kind !== 'outlier_solo') {
      return {
        ...cell,
        flags: [],
      };
    }

    const baseline = baselineByKey.get(
      baselineKey(cell.baseClass, cell.level, cell.encounter, cell.monsterRole),
    );
    const flags: BalanceCellResult['flags'] = [];
    let dprRatioVsBaseline: number | undefined;
    let ttkRatioVsBaseline: number | undefined;

    if (baseline) {
      if (baseline.dpr.totalDamage > 0) {
        dprRatioVsBaseline = cell.dpr.totalDamage / baseline.dpr.totalDamage;
        if (dprRatioVsBaseline >= resolved.severeDprRatio) {
          flags.push({
            kind: 'severe_dpr',
            detail: `DPR ratio ${dprRatioVsBaseline.toFixed(2)}x >= ${resolved.severeDprRatio.toFixed(2)}x vs ${baseline.buildName}`,
          });
        } else if (dprRatioVsBaseline >= resolved.highDprRatio) {
          flags.push({
            kind: 'high_dpr',
            detail: `DPR ratio ${dprRatioVsBaseline.toFixed(2)}x >= ${resolved.highDprRatio.toFixed(2)}x vs ${baseline.buildName}`,
          });
        }
      }

      if (baseline.turns.average > 0) {
        ttkRatioVsBaseline = cell.turns.average / baseline.turns.average;
        if (ttkRatioVsBaseline <= resolved.fastTtkRatio) {
          flags.push({
            kind: 'fast_kill',
            detail: `TTK ratio ${ttkRatioVsBaseline.toFixed(2)}x <= ${resolved.fastTtkRatio.toFixed(2)}x vs ${baseline.buildName}`,
          });
        }
      }
    }

    return {
      ...cell,
      dprRatioVsBaseline,
      ttkRatioVsBaseline,
      flags,
    };
  });
}

function collectBalanceCellJobs(options: {
  levels?: readonly number[];
  buildGroups?: string[];
  matrixSpecs?: readonly MatrixSpecEntry[];
  encounter?: EncounterKind;
  monsterRoles?: readonly RiseMonsterRole[];
  iterations: number;
  seed: number;
  verbose: boolean;
  warnings: string[];
}): SnapshotCellJob[] {
  const stockMonsters = getSharedStockMonsters();
  const partyTeamName = 'Party';
  const enemyTeamName = 'Enemies';
  const sharedOptions: SharedBalanceMatrixOptions = {
    stockMonsters,
    encounter: options.encounter,
    monsterRoles: options.monsterRoles,
    partyTeamName,
    enemyTeamName,
    iterations: options.iterations,
    seed: options.seed,
    warnings: options.warnings,
    verbose: options.verbose,
    averageStockCache: new Map(),
  };

  let jobs: SnapshotCellJob[] = [];
  if (options.matrixSpecs && options.matrixSpecs.length > 0) {
    for (const entry of options.matrixSpecs) {
      try {
        const loaded = loadRawBuild(entry.draft, {
          throwOnError: true,
          combatState: 'in_combat',
        });
        jobs = jobs.concat(
          collectEncounterCellJobsForTeam(sharedOptions, {
            buildName: entry.selection.name ?? entry.draft.name,
            kind: 'matrix_solo',
            baseClass: entry.selection.baseClass,
            level: entry.selection.level,
            partyMembers: [loaded.snapshot],
            components: entry.selection,
            warningCount: entry.warningCount,
          }),
        );
      } catch (err) {
        options.warnings.push(
          `Warning: Failed to load matrix build "${entry.selection.name ?? entry.draft.name}": ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
    return jobs;
  }
  if (options.levels) {
    jobs = jobs.concat(collectLevelBasedCellJobs({ levels: options.levels, ...sharedOptions }));
  }
  if (options.buildGroups) {
    for (const buildGroup of options.buildGroups) {
      jobs = jobs.concat(
        collectBuildGroupCellJobs({ buildGroup, levels: options.levels, ...sharedOptions }),
      );
    }
  }
  return jobs;
}

/**
 * Runs the balance benchmark matrix against StockMonsters across requested levels
 * and/or build groups.
 * When `monsterRoles` is omitted, each entry faces random stock characters
 * (`average_stock`) and a standard 4-role monster party (`std_monsters`) with
 * both sides randomized to 1–4 combatants per fight, plus a single elite leader (4v1).
 */
export function runBalanceMatrix(options: BalanceMatrixOptions): BalanceMatrixReport {
  const iterations = options.iterations ?? 200;
  if (!Number.isInteger(iterations) || iterations <= 0) {
    throw new Error(`iterations must be a positive integer (received ${iterations}).`);
  }

  const seed = options.seed;
  const levels = options.levels;
  const encounter = options.encounter;
  const monsterRoles = options.monsterRoles;
  const verbose = options.verbose ?? false;
  const thresholds: OutlierThresholds = {
    ...DEFAULT_OUTLIER_THRESHOLDS,
    ...options.thresholds,
  };

  const startMs = Date.now();
  const warnings: string[] = [];
  const jobs = collectBalanceCellJobs({
    levels,
    buildGroups: options.buildGroups,
    matrixSpecs: options.matrixSpecs,
    encounter,
    monsterRoles,
    iterations,
    seed,
    verbose,
    warnings,
  });
  const rawCells = jobs.map((job) => runSnapshotCell(job));

  const cells = classifyOutliers(rawCells, thresholds);
  const outliers = cells.filter((c) => c.flags.length > 0);
  const durationMs = Date.now() - startMs;

  return {
    seed,
    iterations,
    buildGroups: options.buildGroups,
    levels,
    encounter,
    monsterRoles,
    thresholds,
    durationMs,
    warnings,
    cells,
    outliers,
  };
}

export interface ParallelBalanceMatrixOptions extends BalanceMatrixOptions {
  /** Number of worker_threads workers to use. Defaults to min(cpus - 1, 8) when non-verbose. */
  workers?: number;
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
): Promise<BalanceCellResult[]> {
  const results = new Array<BalanceCellResult>(jobs.length);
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
          (msg: { index: number; result?: BalanceCellResult; error?: string }) => {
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
 * Runs the balance benchmark matrix with cell-level `worker_threads` parallelism
 * when running compiled JS (`balance_cell_worker.js` exists next to this module).
 * Falls back cleanly to sequential execution when `workers <= 1`, `jobs.length <= 1`,
 * `verbose === true`, or when executing directly from TypeScript source via `tsx`.
 */
export async function runBalanceMatrixParallel(
  options: ParallelBalanceMatrixOptions,
): Promise<BalanceMatrixReport> {
  const iterations = options.iterations ?? 200;
  if (!Number.isInteger(iterations) || iterations <= 0) {
    throw new Error(`iterations must be a positive integer (received ${iterations}).`);
  }

  const seed = options.seed;
  const levels = options.levels;
  const encounter = options.encounter;
  const monsterRoles = options.monsterRoles;
  const verbose = options.verbose ?? false;
  const thresholds: OutlierThresholds = {
    ...DEFAULT_OUTLIER_THRESHOLDS,
    ...options.thresholds,
  };

  const startMs = Date.now();
  const warnings: string[] = [];
  const jobs = collectBalanceCellJobs({
    levels,
    buildGroups: options.buildGroups,
    matrixSpecs: options.matrixSpecs,
    encounter,
    monsterRoles,
    iterations,
    seed,
    verbose,
    warnings,
  });

  const workerScriptPath = path.resolve(__dirname, 'balance_cell_worker.js');
  const requestedWorkers =
    options.workers !== undefined
      ? Math.max(1, Math.min(Math.floor(options.workers), Math.max(1, jobs.length)))
      : resolveDefaultWorkerCount(jobs.length, verbose);
  const canUseWorkers =
    requestedWorkers > 1 &&
    jobs.length > 1 &&
    __filename.endsWith('.js') &&
    fs.existsSync(workerScriptPath);

  const rawCells = canUseWorkers
    ? await runJobsInWorkerPool(jobs, requestedWorkers, workerScriptPath)
    : jobs.map((job) => runSnapshotCell(job));

  const cells = classifyOutliers(rawCells, thresholds);
  const outliers = cells.filter((c) => c.flags.length > 0);
  const durationMs = Date.now() - startMs;

  return {
    seed,
    iterations,
    buildGroups: options.buildGroups,
    levels,
    encounter,
    monsterRoles,
    thresholds,
    durationMs,
    warnings,
    cells,
    outliers,
  };
}

interface AverageStockSquad {
  label: string;
  members: CombatantSnapshot[];
}

interface SharedBalanceMatrixOptions {
  encounter?: EncounterKind;
  enemyTeamName: string;
  monsterRoles?: readonly RiseMonsterRole[];
  stockMonsters: StockMonsters;
  iterations: number;
  partyTeamName: string;
  seed: number;
  verbose: boolean;
  warnings: string[];
  averageStockCache: Map<number, AverageStockSquad>;
}

function shouldRunEncounter(shared: SharedBalanceMatrixOptions, kind: EncounterKind): boolean {
  return shared.encounter === undefined || shared.encounter === kind;
}

function getAverageStockSquad(
  shared: SharedBalanceMatrixOptions,
  level: number,
): AverageStockSquad {
  const cached = shared.averageStockCache.get(level);
  if (cached) {
    return cached;
  }

  const stock = getSharedStock();
  const specs = generateStockBuildSpecs({ level, stock });
  const rng = createSeededRng(shared.seed ^ Math.imul(level, 0x9e3779b1));
  const pool = [...specs];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const chosen = pool.slice(0, Math.min(SQUAD_SIZE, pool.length));
  const rawSnapshots = chosen.map(
    (spec) =>
      loadRawBuild(spec, {
        teamName: shared.enemyTeamName,
        combatState: 'in_combat',
      }).snapshot,
  );
  const members = withUniqueMemberIds(rawSnapshots, '_avg_', shared.enemyTeamName);
  const entry: AverageStockSquad = {
    label: `Average Stock (L${level}): ${chosen.map((s) => s.name).join(', ')}`,
    members,
  };
  shared.averageStockCache.set(level, entry);
  return entry;
}

function collectEncounterCellJobsForTeam(
  shared: SharedBalanceMatrixOptions,
  team: {
    buildName: string;
    kind: BalanceCellResult['kind'];
    baseClass: RiseBaseClass;
    level: number;
    partyMembers: readonly CombatantSnapshot[];
    dprDivisor?: number;
    components?: BuildComponentSelection;
    warningCount?: number;
  },
): SnapshotCellJob[] {
  const jobs: SnapshotCellJob[] = [];
  const common = {
    buildName: team.buildName,
    kind: team.kind,
    baseClass: team.baseClass,
    level: team.level,
    partyTeamName: shared.partyTeamName,
    enemyTeamName: shared.enemyTeamName,
    partyMembers: team.partyMembers,
    iterations: shared.iterations,
    seed: shared.seed,
    dprDivisor: team.dprDivisor,
    verbose: shared.verbose,
    ...(team.components !== undefined ? { components: team.components } : {}),
    ...(team.warningCount !== undefined ? { warningCount: team.warningCount } : {}),
  };

  // 1. Average Stock (1-4 random stock characters vs 1-4 party members per fight)
  if (shouldRunEncounter(shared, 'average_stock')) {
    const averageStock = getAverageStockSquad(shared, team.level);
    jobs.push({
      ...common,
      encounter: 'average_stock',
      enemyLabel: averageStock.label,
      enemyMembers: averageStock.members,
      randomizeTeamSizes: { min: 1, max: SQUAD_SIZE },
    });
  }

  if (shared.monsterRoles === undefined) {
    if (shared.encounter === 'non_elite_squad') {
      shared.warnings.push(
        `Warning: Encounter "non_elite_squad" requires --monster-role; skipping non_elite_squad.`,
      );
    }

    // 2. Standard 4-role non-elite monster party (1-4 monsters vs 1-4 party members per fight)
    if (shouldRunEncounter(shared, 'std_monsters')) {
      const partyMonsters: CombatantSnapshot[] = [];
      const missingNames: string[] = [];
      for (const role of STANDARD_MONSTER_PARTY_ROLES) {
        const built = buildStockMonsterSnapshot(
          shared.stockMonsters,
          role,
          team.level,
          false,
          shared.enemyTeamName,
        );
        if (built) {
          partyMonsters.push(built.snapshot);
        } else {
          missingNames.push(formatStockMonsterName(role, team.level, false));
        }
      }
      if (missingNames.length === 0) {
        jobs.push({
          ...common,
          encounter: 'std_monsters',
          enemyLabel: `Monster Party (L${team.level})`,
          enemyMembers: partyMonsters,
          randomizeTeamSizes: { min: 1, max: SQUAD_SIZE },
        });
      } else {
        shared.warnings.push(
          `Warning: Missing stock monster(s) ${missingNames.join(', ')}; skipping standard monster party.`,
        );
      }
    }

    // 3. Single default elite (leader)
    if (shouldRunEncounter(shared, 'solo_elite')) {
      const elite = buildStockMonsterSnapshot(
        shared.stockMonsters,
        DEFAULT_ELITE_ROLE,
        team.level,
        true,
        shared.enemyTeamName,
      );
      if (elite) {
        jobs.push({
          ...common,
          encounter: 'solo_elite',
          monsterRole: DEFAULT_ELITE_ROLE,
          enemyLabel: `1x ${elite.name}`,
          enemyMembers: [elite.snapshot],
        });
      } else {
        shared.warnings.push(
          `Warning: Missing stock monster ${formatStockMonsterName(DEFAULT_ELITE_ROLE, team.level, true)}; skipping solo elite.`,
        );
      }
    }

    return jobs;
  }

  if (shared.encounter === 'std_monsters') {
    shared.warnings.push(
      `Warning: Encounter "std_monsters" is not used with --monster-role; skipping std_monsters.`,
    );
  }

  for (const role of shared.monsterRoles) {
    // 2. 4x Non-Elite Squad
    if (shouldRunEncounter(shared, 'non_elite_squad')) {
      const nonElite = buildStockMonsterSnapshot(
        shared.stockMonsters,
        role,
        team.level,
        false,
        shared.enemyTeamName,
      );
      if (nonElite) {
        const squadSnapshots = withUniqueMemberIds(
          Array.from({ length: SQUAD_SIZE }, () => nonElite.snapshot),
          '_',
          shared.enemyTeamName,
        );
        jobs.push({
          ...common,
          encounter: 'non_elite_squad',
          monsterRole: role,
          enemyLabel: `${SQUAD_SIZE}x ${nonElite.name}`,
          enemyMembers: squadSnapshots,
        });
      } else {
        shared.warnings.push(
          `Warning: Missing stock monster ${formatStockMonsterName(role, team.level, false)}; skipping squad.`,
        );
      }
    }

    // 3. 1x Solo Elite
    if (shouldRunEncounter(shared, 'solo_elite')) {
      const elite = buildStockMonsterSnapshot(
        shared.stockMonsters,
        role,
        team.level,
        true,
        shared.enemyTeamName,
      );
      if (elite) {
        jobs.push({
          ...common,
          encounter: 'solo_elite',
          monsterRole: role,
          enemyLabel: `1x ${elite.name}`,
          enemyMembers: [elite.snapshot],
        });
      } else {
        shared.warnings.push(
          `Warning: Missing stock monster ${formatStockMonsterName(role, team.level, true)}; skipping solo elite.`,
        );
      }
    }
  }

  return jobs;
}

interface LevelBasedBalanceMatrixOptions extends SharedBalanceMatrixOptions {
  levels: readonly number[];
}

function collectLevelBasedCellJobs(options: LevelBasedBalanceMatrixOptions): SnapshotCellJob[] {
  const jobs: SnapshotCellJob[] = [];
  const stock = getSharedStock();

  for (const level of options.levels) {
    const partySpecs = PARTY_CLASS_NAMES.map((className) =>
      stockCharacterToBuildSpec(stock, `${className} ${level}`),
    );
    const partySnapshots = partySpecs.map(
      (spec) =>
        loadRawBuild(spec, {
          teamName: options.partyTeamName,
          combatState: 'in_combat',
        }).snapshot,
    );

    jobs.push(
      ...collectEncounterCellJobsForTeam(options, {
        buildName: `Standard Party ${level}`,
        kind: 'stock_party',
        baseClass: 'fighter',
        level,
        partyMembers: partySnapshots,
      }),
    );
  }

  return jobs;
}

interface BuildGroupBalanceMatrixOptions extends SharedBalanceMatrixOptions {
  buildGroup: string;
  levels?: readonly number[];
}

function collectBuildGroupCellJobs(options: BuildGroupBalanceMatrixOptions): SnapshotCellJob[] {
  const jobs: SnapshotCellJob[] = [];

  const builds =
    options.buildGroup === 'stock'
      ? (() => {
          const stockLevels =
            options.levels && options.levels.length > 0
              ? options.levels
              : [DEFAULT_STOCK_BUILD_LEVEL];
          const stock = getSharedStock();
          return stockLevels.flatMap((level) =>
            generateStockBuildSpecs({ level, stock }).map((spec) =>
              loadRawBuild(spec, {
                teamName: options.partyTeamName,
                combatState: 'in_combat',
              }),
            ),
          );
        })()
      : loadBuildsFromBuildGroup(options.buildGroup, {
          teamName: options.partyTeamName,
          combatState: 'in_combat',
        });

  for (const build of builds) {
    const squadSnapshots = withUniqueMemberIds(
      Array.from({ length: SQUAD_SIZE }, () => build.snapshot),
      '_',
      options.partyTeamName,
    );

    jobs.push(
      ...collectEncounterCellJobsForTeam(options, {
        buildName: build.spec.name,
        kind: 'stock_solo',
        baseClass: build.spec.identity.baseClass,
        level: build.spec.identity.level,
        partyMembers: squadSnapshots,
        dprDivisor: SQUAD_SIZE,
      }),
    );
  }

  return jobs;
}

function loadBuildsFromBuildGroup(buildGroup: string, options: LoadBuildOptions): LoadedBuild[] {
  return readBuildGroup(buildGroup, { throwOnError: true }).map((entry) =>
    loadBuildSpec(entry.spec!, { ...options, initialDiagnostics: entry.diagnostics }),
  );
}

function fmtCvPct(variance: CombatantTurnDamageStats | undefined): string {
  return variance === undefined ? '-' : `${variance.cvPct.toFixed(0)}%`;
}

function fmtAccPct(hitRate: number | undefined): string {
  return hitRate === undefined ? '-' : `${hitRate.toFixed(1)}%`;
}

const MAX_ABILITIES_COLUMN_WIDTH = 80;

function fmtStandardActions(
  actions: BalanceCellResult['standardActions'],
  maxWidth: number = MAX_ABILITIES_COLUMN_WIDTH,
): string {
  if (!actions || actions.length === 0) {
    return '-';
  }
  const formatted = actions
    .filter((entry) => entry.usagePct > 1)
    .map((entry) => {
      const pct = entry.usagePct >= 0.5 ? `${Math.round(entry.usagePct)}%` : '<1%';
      return `${entry.ability} (${pct})`;
    });
  const full = formatted.join(', ');
  if (full.length <= maxWidth) {
    return full;
  }

  const ellipsis = '...';
  const suffix = `, ${ellipsis}`;
  const kept: string[] = [];
  let currentLength = 0;

  for (const item of formatted) {
    const nextLength = kept.length === 0 ? item.length : currentLength + 2 + item.length;
    if (nextLength + suffix.length > maxWidth) {
      break;
    }
    kept.push(item);
    currentLength = nextLength;
  }

  if (kept.length === 0) {
    return `${full.slice(0, Math.max(0, maxWidth - ellipsis.length))}${ellipsis}`;
  }
  return `${kept.join(', ')}${suffix}`;
}

type TableColumnAlign = 'left' | 'right';

interface TableColumnSpec {
  header: string;
  align: TableColumnAlign;
}

function formatAlignedMarkdownTable(columns: TableColumnSpec[], rows: string[][]): string[] {
  const widths = columns.map((col, idx) =>
    Math.max(3, col.header.length, ...rows.map((row) => row[idx].length)),
  );
  const padCell = (value: string, width: number, align: TableColumnAlign) =>
    align === 'right' ? value.padStart(width) : value.padEnd(width);
  const formatRow = (cells: string[]) =>
    `| ${cells.map((cell, idx) => padCell(cell, widths[idx], columns[idx].align)).join(' | ')} |`;
  const separator = `| ${widths
    .map((width, idx) =>
      columns[idx].align === 'right' ? `${'-'.repeat(width - 1)}:` : `:${'-'.repeat(width - 1)}`,
    )
    .join(' | ')} |`;

  return [formatRow(columns.map((col) => col.header)), separator, ...rows.map(formatRow)];
}

function getCellDpr(cell: BalanceCellResult): number {
  return cell.damageVariance && cell.damageVariance.turns > 0
    ? cell.damageVariance.mean
    : cell.dpr.totalDamage;
}

export type BalanceSortKey = 'build' | 'dpr' | 'winrate' | 'accuracy' | 'cv';

export const BALANCE_SORT_KEYS: readonly BalanceSortKey[] = [
  'build',
  'dpr',
  'winrate',
  'accuracy',
  'cv',
];

export const DEFAULT_BALANCE_SORT: BalanceSortKey = 'build';

export function parseBalanceSort(value: string): BalanceSortKey {
  const normalized = value.trim().toLowerCase() as BalanceSortKey;
  if (!BALANCE_SORT_KEYS.includes(normalized)) {
    throw new Error(
      `Invalid --sort value: "${value}". Expected one of: ${BALANCE_SORT_KEYS.join(', ')}.`,
    );
  }
  return normalized;
}

function getSortMetric(cell: BalanceCellResult, sortKey: BalanceSortKey): number | undefined {
  switch (sortKey) {
    case 'dpr':
      return getCellDpr(cell);
    case 'winrate':
      return cell.winRate;
    case 'accuracy':
      return cell.standardActionHitRate;
    case 'cv':
      return cell.damageVariance?.cvPct;
    case 'build':
      return undefined;
  }
}

function compareByBuildLevelEncounter(a: BalanceCellResult, b: BalanceCellResult): number {
  return (
    a.buildName.localeCompare(b.buildName) ||
    a.level - b.level ||
    a.encounter.localeCompare(b.encounter)
  );
}

function compareMetricDesc(a: number | undefined, b: number | undefined): number {
  if (a === undefined && b === undefined) {
    return 0;
  }
  if (a === undefined) {
    return 1;
  }
  if (b === undefined) {
    return -1;
  }
  return b - a;
}

function averageDefined(values: readonly (number | undefined)[]): number | undefined {
  let sum = 0;
  let count = 0;
  for (const value of values) {
    if (value !== undefined) {
      sum += value;
      count += 1;
    }
  }
  return count === 0 ? undefined : sum / count;
}

/**
 * Sorts balance matrix cells according to `--sort` and `--sort-by-build`.
 */
export function sortBalanceCells(
  cells: readonly BalanceCellResult[],
  sortKey: BalanceSortKey = DEFAULT_BALANCE_SORT,
  sortByBuild: boolean = false,
): BalanceCellResult[] {
  const copy = [...cells];
  if (sortKey === 'build') {
    return copy.sort(compareByBuildLevelEncounter);
  }

  if (!sortByBuild) {
    return copy.sort(
      (a, b) =>
        compareMetricDesc(getSortMetric(a, sortKey), getSortMetric(b, sortKey)) ||
        compareByBuildLevelEncounter(a, b),
    );
  }

  const groups = new Map<string, BalanceCellResult[]>();
  for (const cell of copy) {
    const key = `${cell.buildName}\0${cell.level}`;
    const bucket = groups.get(key);
    if (bucket) {
      bucket.push(cell);
    } else {
      groups.set(key, [cell]);
    }
  }

  const rankedGroups = [...groups.values()].map((groupCells) => {
    const sortedCells = [...groupCells].sort(compareByBuildLevelEncounter);
    const avg = averageDefined(sortedCells.map((cell) => getSortMetric(cell, sortKey)));
    return { cells: sortedCells, avg };
  });

  rankedGroups.sort(
    (a, b) =>
      compareMetricDesc(a.avg, b.avg) || compareByBuildLevelEncounter(a.cells[0], b.cells[0]),
  );

  return rankedGroups.flatMap((group) => group.cells);
}

/**
 * Renders a concise markdown summary of the balance matrix and flagged outliers.
 */
export function buildMarkdownSummary(report: BalanceMatrixReport): string {
  const totalCompatWarnings = report.cells.reduce((sum, c) => sum + (c.warningCount ?? 0), 0);
  const lines: string[] = [
    '# Balance Diagnostics Matrix',
    '',
    `- Seed: \`${report.seed}\``,
    `- Iterations: \`${report.iterations}\``,
    report.buildGroups ? `- Build groups: '${report.buildGroups.join(', ')}'` : '',
    report.levels ? `- Levels: \`${report.levels.join(', ')}\`` : '',
    report.encounter ? `- Encounter: \`${report.encounter}\`` : '',
    report.monsterRoles
      ? `- Monster roles: \`${report.monsterRoles.join(', ')}\``
      : `- Monster roles: \`standard party (${STANDARD_MONSTER_PARTY_ROLES.join(', ')}) + elite ${DEFAULT_ELITE_ROLE}\``,
    `- Pipeline: \`compiler\``,
    `- DPR: damage per acting combatant turn`,
    `- Thresholds: high DPR >= \`${report.thresholds.highDprRatio}\`, severe DPR >= \`${report.thresholds.severeDprRatio}\`, fast kill <= \`${report.thresholds.fastTtkRatio}\``,
    `- Cells: \`${report.cells.length}\` | Flagged outlier cells: \`${report.outliers.length}\`${totalCompatWarnings > 0 ? ` | Compatibility warnings: \`${totalCompatWarnings}\`` : ''}`,
    `- Runtime: \`${(report.durationMs / 1000).toFixed(2)}s\``,
    '',
  ].filter(Boolean);

  if (report.warnings.length > 0) {
    lines.push('## Warnings', '');
    for (const warning of report.warnings) {
      lines.push(`- ${warning}`);
    }
    lines.push('');
  }

  const columns: TableColumnSpec[] = [
    { header: 'Build', align: 'left' },
    { header: 'Lvl', align: 'right' },
    { header: 'Encounter', align: 'left' },
    { header: 'Win%', align: 'right' },
    { header: 'Avg Turns', align: 'right' },
    { header: 'DPR', align: 'right' },
    { header: 'CV%', align: 'right' },
    { header: 'Acc%', align: 'right' },
    { header: 'Abilities', align: 'left' },
  ];

  const fmtDpr = (cell: BalanceCellResult): string => getCellDpr(cell).toFixed(2);

  const rows = report.cells.map((cell) => [
    cell.buildName,
    String(cell.level),
    cell.encounter,
    `${cell.winRate.toFixed(1)}%`,
    cell.turns.average.toFixed(2),
    fmtDpr(cell),
    fmtCvPct(cell.damageVariance),
    fmtAccPct(cell.standardActionHitRate),
    fmtStandardActions(cell.standardActions),
  ]);

  lines.push('## Matrix Results', '', ...formatAlignedMarkdownTable(columns, rows));

  lines.push('');
  if (report.outliers.length > 0) {
    lines.push('## Flagged Outliers', '');
    for (const cell of report.outliers) {
      const details = cell.flags.map((f) => `${f.kind} (${f.detail})`).join('; ');
      lines.push(`- **${cell.buildName}** [${cell.encounter}]: ${details}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}
