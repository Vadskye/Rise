import type { RiseBaseClass, RiseMonsterRole } from '@src/character_sheet/rise_data';
import { StockCharacters } from '@src/character_sheet/stock_characters';
import { loadBuildSpec, loadRawBuild, LoadBuildOptions } from '@src/builds/build_loader';
import { readBuildGroup } from '@src/builds/read_build_file';
import type { LoadedBuild } from '@src/builds/build_spec_types';
import { stockCharacterToBuildSpec } from '@src/builds/creature_to_build_spec';
import {
  buildSnapshotForCreature,
  CombatScenario,
  CombatSimulationResult,
  emptyDprAttribution,
} from '@src/combat/combat_scenario';
import type { CombatantSnapshot, DprAttribution, TurnsPercentiles } from '@src/combat/combat_types';
import {
  formatStockMonsterName,
  STOCK_MONSTER_ROLES,
  StockMonsters,
} from '@src/monsters/stock_monsters';

export type EncounterKind = 'evil_twins' | 'non_elite_swarm' | 'solo_non_elite' | 'solo_elite';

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
  kind: 'stock_party' | 'stock_solo' | 'outlier_solo';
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
  topAbilities: Array<{ ability: string; dpr: number; sharePct: number }>;
  dprRatioVsBaseline?: number;
  ttkRatioVsBaseline?: number;
  flags: Array<{ kind: 'high_dpr' | 'severe_dpr' | 'fast_kill'; detail: string }>;
}

export interface BalanceMatrixReport {
  buildGroups?: string[];
  cells: BalanceCellResult[];
  durationMs: number;
  iterations: number;
  levels?: readonly number[];
  monsterRoles?: readonly RiseMonsterRole[];
  outliers: BalanceCellResult[];
  seed: number;
  thresholds: OutlierThresholds;
  useCompiler: boolean;
  warnings: string[];
}

export interface BalanceMatrixOptions {
  buildGroups?: string[];
  iterations?: number;
  legacy?: boolean;
  levels?: readonly number[];
  monsterRoles?: readonly RiseMonsterRole[];
  seed: number;
  thresholds?: Partial<OutlierThresholds>;
  verbose?: boolean;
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
 * never collides when cloning combatants for evil_twins or multi-monster swarms.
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

function buildCellFromResult(params: {
  buildName: string;
  kind: BalanceCellResult['kind'];
  baseClass: RiseBaseClass;
  level: number;
  encounter: EncounterKind;
  monsterRole?: RiseMonsterRole;
  enemyLabel: string;
  teamName: string;
  iterations: number;
  seed: number;
  result: CombatSimulationResult;
}): BalanceCellResult {
  const { teamName, result } = params;
  const dpr = result.averageDprByTeam?.[teamName] ?? emptyDprAttribution();
  const totalDpr = dpr.totalDamage;
  const topAbilities = Object.entries(result.averageDprByAbility?.[teamName] ?? {})
    .map(([ability, attr]) => ({
      ability,
      dpr: attr.totalDamage,
      sharePct: totalDpr > 0 ? (attr.totalDamage / totalDpr) * 100 : 0,
    }))
    .filter((entry) => entry.dpr > 0)
    .sort((a, b) => b.dpr - a.dpr)
    .slice(0, 5);

  const percentiles = result.turnsPercentiles ?? {
    min: result.averageTurns,
    median: result.averageTurns,
    p90: result.averageTurns,
    max: result.averageTurns,
  };

  return {
    buildName: params.buildName,
    kind: params.kind,
    baseClass: params.baseClass,
    level: params.level,
    encounter: params.encounter,
    ...(params.monsterRole !== undefined ? { monsterRole: params.monsterRole } : {}),
    enemyLabel: params.enemyLabel,
    iterations: params.iterations,
    seed: params.seed,
    winRate: result.winRates[teamName] ?? 0,
    drawRate: result.drawRate ?? 0,
    avgHpPercentRemaining: result.averageHpPercentRemaining[teamName] ?? 0,
    avgVitalWounds: result.averageVitalWoundsByTeam?.[teamName] ?? 0,
    turns: {
      average: result.averageTurns,
      min: percentiles.min,
      median: percentiles.median,
      p90: percentiles.p90,
      max: percentiles.max,
    },
    dpr,
    topAbilities,
    flags: [],
  };
}

function runSnapshotCell(params: {
  buildName: string;
  kind: BalanceCellResult['kind'];
  baseClass: RiseBaseClass;
  level: number;
  encounter: EncounterKind;
  monsterRole?: RiseMonsterRole;
  enemyLabel: string;
  partyTeamName: string;
  enemyTeamName: string;
  partyMembers: readonly CombatantSnapshot[];
  enemyMembers: readonly CombatantSnapshot[];
  iterations: number;
  seed: number;
  verbose: boolean;
}): BalanceCellResult {
  if (params.enemyMembers.length === 0) {
    throw new Error(
      `Cannot run ${params.buildName} (${params.encounter}) with an empty enemy team.`,
    );
  }
  const scenario = CombatScenario.fromSnapshots([
    { name: params.partyTeamName, members: [...params.partyMembers] },
    { name: params.enemyTeamName, members: [...params.enemyMembers] },
  ]);
  const result = scenario.simulate(params.iterations, {
    seed: params.seed,
    verbose: params.verbose,
  });
  return buildCellFromResult({
    buildName: params.buildName,
    kind: params.kind,
    baseClass: params.baseClass,
    level: params.level,
    encounter: params.encounter,
    monsterRole: params.monsterRole,
    enemyLabel: params.enemyLabel,
    teamName: params.partyTeamName,
    iterations: params.iterations,
    seed: params.seed,
    result,
  });
}

/**
 * Runs the balance benchmark matrix against StockMonsters across requested levels
 * (evil twins + per-role swarm and solo elite) and/or build groups.
 */
export function runBalanceMatrix(options: BalanceMatrixOptions): BalanceMatrixReport {
  const iterations = options.iterations ?? 200;
  if (!Number.isInteger(iterations) || iterations <= 0) {
    throw new Error(`iterations must be a positive integer (received ${iterations}).`);
  }

  const seed = options.seed;
  const levels = options.levels;
  const monsterRoles = options.monsterRoles ?? STOCK_MONSTER_ROLES;
  const useCompiler = !options.legacy;
  const verbose = options.verbose ?? false;
  const thresholds: OutlierThresholds = {
    ...DEFAULT_OUTLIER_THRESHOLDS,
    ...options.thresholds,
  };

  const startMs = Date.now();
  const stockMonsters = getSharedStockMonsters();

  const warnings: string[] = [];
  let rawCells: BalanceCellResult[] = [];
  const partyTeamName = 'Party';
  const enemyTeamName = 'Enemies';

  const sharedOptions = {
    stockMonsters,
    monsterRoles,
    useCompiler,
    partyTeamName,
    enemyTeamName,
    iterations,
    seed,
    warnings,
    verbose,
  };

  if (levels) {
    rawCells = rawCells.concat(runLevelBasedBalanceMatrix({ levels, ...sharedOptions }));
  }

  if (options.buildGroups) {
    for (const buildGroup of options.buildGroups) {
      rawCells = rawCells.concat(runBuildGroupBalanceMatrix({ buildGroup, ...sharedOptions }));
    }
  }

  const cells = classifyOutliers(rawCells, thresholds);
  const outliers = cells.filter((c) => c.flags.length > 0);
  const durationMs = Date.now() - startMs;

  return {
    seed,
    iterations,
    buildGroups: options.buildGroups,
    levels,
    monsterRoles,
    thresholds,
    useCompiler,
    durationMs,
    warnings,
    cells,
    outliers,
  };
}

interface SharedBalanceMatrixOptions {
  enemyTeamName: string;
  monsterRoles: readonly RiseMonsterRole[];
  stockMonsters: StockMonsters;
  iterations: number;
  partyTeamName: string;
  seed: number;
  useCompiler: boolean;
  verbose: boolean;
  warnings: string[];
}

interface LevelBasedBalanceMatrixOptions extends SharedBalanceMatrixOptions {
  levels: readonly number[];
}

function runLevelBasedBalanceMatrix({
  enemyTeamName,
  partyTeamName,
  stockMonsters,
  monsterRoles,
  levels,
  useCompiler,
  iterations,
  seed,
  warnings,
  verbose,
}: LevelBasedBalanceMatrixOptions): BalanceCellResult[] {
  const rawCells: BalanceCellResult[] = [];

  const stock = getSharedStock();

  for (const level of levels) {
    const partySpecs = PARTY_CLASS_NAMES.map((className) =>
      stockCharacterToBuildSpec(stock, `${className} ${level}`),
    );
    const partySnapshots = partySpecs.map(
      (spec) =>
        loadRawBuild(spec, {
          teamName: partyTeamName,
          useCompiler,
          actionMode: 'fallback',
        }).snapshot,
    );

    // 1. Party vs Evil Twins
    const twinSnapshots = withUniqueMemberIds(partySnapshots, '_twin', enemyTeamName);
    rawCells.push(
      runSnapshotCell({
        buildName: `Standard Party ${level}`,
        kind: 'stock_party',
        baseClass: 'fighter',
        level,
        encounter: 'evil_twins',
        enemyLabel: `Evil Twins (L${level})`,
        partyTeamName,
        enemyTeamName,
        partyMembers: partySnapshots,
        enemyMembers: twinSnapshots,
        iterations,
        seed,
        verbose,
      }),
    );

    for (const role of monsterRoles) {
      // 2. Party vs 4x Non-Elite Swarm
      const nonElite = buildStockMonsterSnapshot(stockMonsters, role, level, false, enemyTeamName);
      if (nonElite) {
        const swarmSnapshots = withUniqueMemberIds(
          [nonElite.snapshot, nonElite.snapshot, nonElite.snapshot, nonElite.snapshot],
          '_',
          enemyTeamName,
        );
        rawCells.push(
          runSnapshotCell({
            buildName: `Standard Party ${level}`,
            kind: 'stock_party',
            baseClass: 'fighter',
            level,
            encounter: 'non_elite_swarm',
            monsterRole: role,
            enemyLabel: `4x ${nonElite.name}`,
            partyTeamName,
            enemyTeamName,
            partyMembers: partySnapshots,
            enemyMembers: swarmSnapshots,
            iterations,
            seed,
            verbose,
          }),
        );
      } else {
        warnings.push(
          `Warning: Missing stock monster ${formatStockMonsterName(role, level, false)}; skipping swarm.`,
        );
      }

      // 3. Party vs 1x Solo Elite
      const elite = buildStockMonsterSnapshot(stockMonsters, role, level, true, enemyTeamName);
      if (elite) {
        rawCells.push(
          runSnapshotCell({
            buildName: `Standard Party ${level}`,
            kind: 'stock_party',
            baseClass: 'fighter',
            level,
            encounter: 'solo_elite',
            monsterRole: role,
            enemyLabel: `1x ${elite.name}`,
            partyTeamName,
            enemyTeamName,
            partyMembers: partySnapshots,
            enemyMembers: [elite.snapshot],
            iterations,
            seed,
            verbose,
          }),
        );
      } else {
        warnings.push(
          `Warning: Missing stock monster ${formatStockMonsterName(role, level, true)}; skipping solo elite.`,
        );
      }
    }
  }

  return rawCells;
}

interface BuildGroupBalanceMatrixOptions extends SharedBalanceMatrixOptions {
  buildGroup: string;
}

function runBuildGroupBalanceMatrix({
  enemyTeamName,
  partyTeamName,
  stockMonsters,
  monsterRoles,
  buildGroup,
  useCompiler,
  iterations,
  seed,
  verbose,
}: BuildGroupBalanceMatrixOptions): BalanceCellResult[] {
  const rawCells: BalanceCellResult[] = [];

  const builds = loadBuildsFromBuildGroup(buildGroup, {
    actionMode: 'fallback',
    teamName: partyTeamName,
    useCompiler,
  });

  for (const build of builds) {
    // This is nested deeply enough that it's more convenient to give it a variable
    const baseClass = build.spec.identity.baseClass;

    const twinEnemy = withUniqueMemberIds([build.snapshot], '_twin', enemyTeamName);
    rawCells.push(
      runSnapshotCell({
        baseClass,
        buildName: build.spec.name,
        encounter: 'evil_twins',
        enemyLabel: `1x ${build.spec.name}`,
        enemyMembers: twinEnemy,
        enemyTeamName,
        iterations,
        kind: 'stock_solo',
        level: build.spec.identity.level,
        partyMembers: [build.snapshot],
        partyTeamName,
        seed,
        verbose,
      }),
    );

    for (const role of monsterRoles) {
      const nonElite = buildStockMonsterSnapshot(
        stockMonsters,
        role,
        build.spec.identity.level,
        false,
        enemyTeamName,
      );
      if (nonElite) {
        rawCells.push(
          runSnapshotCell({
            baseClass,
            buildName: build.spec.name,
            encounter: 'solo_non_elite',
            monsterRole: role,
            enemyLabel: `1x ${nonElite.name}`,
            enemyMembers: [nonElite.snapshot],
            enemyTeamName,
            iterations,
            kind: 'stock_solo',
            level: build.spec.identity.level,
            partyMembers: [build.snapshot],
            partyTeamName,
            seed,
            verbose,
          }),
        );
      }

      const elite = buildStockMonsterSnapshot(
        stockMonsters,
        role,
        build.spec.identity.level,
        true,
        enemyTeamName,
      );
      if (elite) {
        rawCells.push(
          runSnapshotCell({
            buildName: build.spec.name,
            kind: 'stock_solo',
            baseClass,
            level: build.spec.identity.level,
            encounter: 'solo_elite',
            monsterRole: role,
            enemyLabel: `1x ${elite.name}`,
            partyTeamName,
            enemyTeamName,
            partyMembers: [build.snapshot],
            enemyMembers: [elite.snapshot],
            iterations,
            seed,
            verbose,
          }),
        );
      }
    }
  }

  return rawCells;
}

function loadBuildsFromBuildGroup(buildGroup: string, options: LoadBuildOptions): LoadedBuild[] {
  return readBuildGroup(buildGroup, { throwOnError: true }).map((entry) =>
    loadBuildSpec(entry.spec!, { ...options, initialDiagnostics: entry.diagnostics }),
  );
}

function fmtRatio(ratio: number | undefined): string {
  return ratio === undefined ? '-' : `${ratio.toFixed(2)}x`;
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

/**
 * Renders a concise markdown summary of the balance matrix and flagged outliers.
 */
export function buildMarkdownSummary(report: BalanceMatrixReport): string {
  const lines: string[] = [
    '# Balance Diagnostics Matrix',
    '',
    `- Seed: \`${report.seed}\``,
    `- Iterations: \`${report.iterations}\``,
    report.buildGroups ? `- Build groups: '${report.buildGroups.join(', ')}'` : '',
    report.levels ? `- Levels: \`${report.levels.join(', ')}\`` : '',
    report.monsterRoles ? `- Monster roles: \`${report.monsterRoles.join(', ')}\`` : '',
    `- Pipeline: \`${report.useCompiler ? 'compiler' : 'legacy'}\``,
    `- Thresholds: high DPR >= \`${report.thresholds.highDprRatio}\`, severe DPR >= \`${report.thresholds.severeDprRatio}\`, fast kill <= \`${report.thresholds.fastTtkRatio}\``,
    `- Cells: \`${report.cells.length}\` | Flagged outlier cells: \`${report.outliers.length}\``,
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
    { header: 'Kind', align: 'left' },
    { header: 'Lvl', align: 'right' },
    { header: 'Encounter', align: 'left' },
    { header: 'Enemy', align: 'left' },
    { header: 'Win%', align: 'right' },
    { header: 'Avg Turns', align: 'right' },
    { header: 'DPR', align: 'right' },
    { header: 'DPR Ratio', align: 'right' },
    { header: 'TTK Ratio', align: 'right' },
    { header: 'Flags', align: 'left' },
  ];

  const rows = report.cells.map((cell) => {
    const flagText = cell.flags.length > 0 ? cell.flags.map((f) => f.kind).join(', ') : '-';
    return [
      cell.buildName,
      cell.kind,
      String(cell.level),
      cell.encounter,
      cell.enemyLabel,
      `${cell.winRate.toFixed(1)}%`,
      cell.turns.average.toFixed(2),
      cell.dpr.totalDamage.toFixed(2),
      fmtRatio(cell.dprRatioVsBaseline),
      fmtRatio(cell.ttkRatioVsBaseline),
      flagText,
    ];
  });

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
