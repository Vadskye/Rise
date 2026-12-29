import * as fs from 'fs';
import * as path from 'path';
import type { RiseBaseClass } from '@src/character_sheet/rise_data';
import { StockCharacters } from '@src/character_sheet/stock_characters';
import { loadBuildSpec } from '@src/builds/build_loader';
import type { CharacterBuildSpec } from '@src/builds/build_spec_types';
import { stockCharacterToBuildSpec } from '@src/builds/creature_to_build_spec';
import {
  buildSnapshotForCreature,
  CombatScenario,
  CombatSimulationResult,
  emptyDprAttribution,
} from '@src/combat/combat_scenario';
import type { CombatantSnapshot, DprAttribution, TurnsPercentiles } from '@src/combat/combat_types';
import { Grimoire } from '@src/monsters/grimoire';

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
  buildId: string;
  buildName: string;
  kind: 'stock_party' | 'stock_solo' | 'outlier_solo';
  baseClass: RiseBaseClass;
  level: number;
  encounter: EncounterKind;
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
  seed: number;
  iterations: number;
  levels: number[];
  thresholds: OutlierThresholds;
  useCompiler: boolean;
  durationMs: number;
  warnings: string[];
  cells: BalanceCellResult[];
  outliers: BalanceCellResult[];
}

export interface BalanceMatrixOptions {
  iterations?: number;
  seed: number;
  levels?: readonly number[];
  thresholds?: Partial<OutlierThresholds>;
  legacy?: boolean;
  verbose?: boolean;
  buildsDir?: string;
}

export interface BuildFileEntry {
  buildId: string;
  filePath: string;
  spec: CharacterBuildSpec;
}

const DEFAULT_BUILDS_DIR = path.resolve(__dirname, '../../data/builds');
const STOCK_SOLO_FILES = [
  'stock_cleric_11.json',
  'stock_fighter_11.json',
  'stock_rogue_11.json',
  'stock_wizard_11.json',
] as const;

const PARTY_CLASS_NAMES = ['Cleric', 'Fighter', 'Rogue', 'Wizard'] as const;

let sharedStock: StockCharacters | null = null;
let sharedGrimoire: Grimoire | null = null;

function getSharedStock(): StockCharacters {
  if (!sharedStock) {
    sharedStock = new StockCharacters();
    sharedStock.addAllCharacters();
  }
  return sharedStock;
}

function getSharedGrimoire(): Grimoire {
  if (!sharedGrimoire) {
    sharedGrimoire = new Grimoire();
    sharedGrimoire.addAllMonsters();
  }
  return sharedGrimoire;
}

function slugifyId(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function buildMonsterSnapshot(
  grimoire: Grimoire,
  monsterName: string,
  teamName: string,
): CombatantSnapshot {
  const monster = grimoire.getMonster(monsterName)!;
  const snapshot = buildSnapshotForCreature(monster, teamName);
  return {
    ...snapshot,
    id: `monster_${slugifyId(monsterName)}`,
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

function readBuildJsonFile(filePath: string): BuildFileEntry {
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as CharacterBuildSpec;
  const buildId = path.basename(filePath, '.json');
  return { buildId, filePath, spec: raw };
}

/**
 * Loads the 7 level-11 outlier build specs:
 * - top-level `data/builds/outlier_*.json` (4 files)
 * - nested `data/builds/outliers/*.json` (3 files)
 */
export function loadOutlierBuildFiles(buildsDir: string = DEFAULT_BUILDS_DIR): BuildFileEntry[] {
  const entries: BuildFileEntry[] = [];

  if (fs.existsSync(buildsDir)) {
    const topFiles = fs
      .readdirSync(buildsDir, { withFileTypes: true })
      .filter((d) => d.isFile() && d.name.startsWith('outlier_') && d.name.endsWith('.json'))
      .map((d) => d.name)
      .sort();
    for (const fileName of topFiles) {
      entries.push(readBuildJsonFile(path.join(buildsDir, fileName)));
    }
  }

  const nestedDir = path.join(buildsDir, 'outliers');
  if (fs.existsSync(nestedDir)) {
    const nestedFiles = fs
      .readdirSync(nestedDir, { withFileTypes: true })
      .filter((d) => d.isFile() && d.name.endsWith('.json'))
      .map((d) => d.name)
      .sort();
    for (const fileName of nestedFiles) {
      entries.push(readBuildJsonFile(path.join(nestedDir, fileName)));
    }
  }

  return entries;
}

function loadStockSoloBuildEntries(
  stock: StockCharacters,
  buildsDir: string = DEFAULT_BUILDS_DIR,
): BuildFileEntry[] {
  const entries: BuildFileEntry[] = [];
  for (const fileName of STOCK_SOLO_FILES) {
    const fullPath = path.join(buildsDir, fileName);
    if (!fs.existsSync(fullPath)) {
      throw new Error(`Missing required stock solo build file: ${fullPath}`);
    }
    entries.push(readBuildJsonFile(fullPath));
  }
  entries.push({
    buildId: 'stock_barbarian_11',
    filePath: 'stock:Barbarian 11',
    spec: stockCharacterToBuildSpec(stock, 'Barbarian 11'),
  });
  return entries;
}

function baselineKey(baseClass: RiseBaseClass, level: number, encounter: EncounterKind): string {
  return `${baseClass}::${level}::${encounter}`;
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
      baselineByKey.set(baselineKey(cell.baseClass, cell.level, cell.encounter), cell);
    }
  }

  return cells.map((cell) => {
    if (cell.kind !== 'outlier_solo') {
      return {
        ...cell,
        flags: [],
      };
    }

    const baseline = baselineByKey.get(baselineKey(cell.baseClass, cell.level, cell.encounter));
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

function findLevelMonsters(
  grimoire: Grimoire,
  level: number,
): { nonEliteName: string | null; eliteName: string | null } {
  let nonEliteName: string | null = null;
  let eliteName: string | null = null;

  for (const name of grimoire.getMonsterNames()) {
    const monster = grimoire.getMonster(name);
    if (!monster || monster.level !== level) {
      continue;
    }
    if (monster.elite && !eliteName) {
      eliteName = name;
    } else if (!monster.elite && !nonEliteName) {
      nonEliteName = name;
    }
    if (nonEliteName && eliteName) {
      break;
    }
  }

  return { nonEliteName, eliteName };
}

function buildCellFromResult(params: {
  buildId: string;
  buildName: string;
  kind: BalanceCellResult['kind'];
  baseClass: RiseBaseClass;
  level: number;
  encounter: EncounterKind;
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
    buildId: params.buildId,
    buildName: params.buildName,
    kind: params.kind,
    baseClass: params.baseClass,
    level: params.level,
    encounter: params.encounter,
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
  buildId: string;
  buildName: string;
  kind: BalanceCellResult['kind'];
  baseClass: RiseBaseClass;
  level: number;
  encounter: EncounterKind;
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
    throw new Error(`Cannot run ${params.buildId} (${params.encounter}) with an empty enemy team.`);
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
    buildId: params.buildId,
    buildName: params.buildName,
    kind: params.kind,
    baseClass: params.baseClass,
    level: params.level,
    encounter: params.encounter,
    enemyLabel: params.enemyLabel,
    teamName: params.partyTeamName,
    iterations: params.iterations,
    seed: params.seed,
    result,
  });
}

/**
 * Runs the balance benchmark matrix across stock parties and (when level 11 is included)
 * the 5 stock_solo baselines and 7 outlier_solo builds.
 */
export function runBalanceMatrix(options: BalanceMatrixOptions): BalanceMatrixReport {
  const iterations = options.iterations ?? 200;
  if (!Number.isInteger(iterations) || iterations <= 0) {
    throw new Error(`iterations must be a positive integer (received ${iterations}).`);
  }

  const seed = options.seed;
  const levels = [...(options.levels ?? DEFAULT_LEVELS)];
  const useCompiler = !options.legacy;
  const verbose = options.verbose ?? false;
  const thresholds: OutlierThresholds = {
    ...DEFAULT_OUTLIER_THRESHOLDS,
    ...options.thresholds,
  };
  const buildsDir = options.buildsDir ?? DEFAULT_BUILDS_DIR;

  const startMs = Date.now();
  const stock = getSharedStock();
  const grimoire = getSharedGrimoire();

  const warnings: string[] = [];
  const rawCells: BalanceCellResult[] = [];
  const partyTeamName = 'Party';
  const enemyTeamName = 'Enemies';

  for (const level of levels) {
    const partySpecs = PARTY_CLASS_NAMES.map((className) =>
      stockCharacterToBuildSpec(stock, `${className} ${level}`),
    );
    const partySnapshots = partySpecs.map(
      (spec) =>
        loadBuildSpec(spec, {
          teamName: partyTeamName,
          useCompiler,
          actionMode: 'fallback',
        }).snapshot,
    );

    // 1. Party vs Evil Twins
    const twinSnapshots = withUniqueMemberIds(partySnapshots, '_twin', enemyTeamName);
    rawCells.push(
      runSnapshotCell({
        buildId: `stock_party_${level}`,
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

    const { nonEliteName, eliteName } = findLevelMonsters(grimoire, level);

    // 2. Party vs 4x Non-Elite Swarm
    if (nonEliteName) {
      const baseSnapshot = buildMonsterSnapshot(grimoire, nonEliteName, enemyTeamName);
      const swarmSnapshots = withUniqueMemberIds(
        [baseSnapshot, baseSnapshot, baseSnapshot, baseSnapshot],
        '_',
        enemyTeamName,
      );
      rawCells.push(
        runSnapshotCell({
          buildId: `stock_party_${level}`,
          buildName: `Standard Party ${level}`,
          kind: 'stock_party',
          baseClass: 'fighter',
          level,
          encounter: 'non_elite_swarm',
          enemyLabel: `4x ${nonEliteName}`,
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
      warnings.push(`Warning: No level ${level} non-elite monster found; skipping swarm.`);
    }

    // 3. Party vs 1x Solo Elite
    if (eliteName) {
      const eliteSnapshot = buildMonsterSnapshot(grimoire, eliteName, enemyTeamName);
      rawCells.push(
        runSnapshotCell({
          buildId: `stock_party_${level}`,
          buildName: `Standard Party ${level}`,
          kind: 'stock_party',
          baseClass: 'fighter',
          level,
          encounter: 'solo_elite',
          enemyLabel: `1x ${eliteName}`,
          partyTeamName,
          enemyTeamName,
          partyMembers: partySnapshots,
          enemyMembers: [eliteSnapshot],
          iterations,
          seed,
          verbose,
        }),
      );
    } else {
      warnings.push(`Warning: No level ${level} elite monster found; skipping solo elite.`);
    }
  }

  // Level-11 solo baselines (5) and outlier builds (7)
  if (levels.includes(11)) {
    const level11Monsters = findLevelMonsters(grimoire, 11);
    const nonElite11Snapshot = level11Monsters.nonEliteName
      ? buildMonsterSnapshot(grimoire, level11Monsters.nonEliteName, enemyTeamName)
      : null;
    const elite11Snapshot = level11Monsters.eliteName
      ? buildMonsterSnapshot(grimoire, level11Monsters.eliteName, enemyTeamName)
      : null;

    const stockSoloEntries = loadStockSoloBuildEntries(stock, buildsDir);
    const stockBaselineByClass = new Map<
      RiseBaseClass,
      { name: string; snapshot: CombatantSnapshot }
    >();

    for (const entry of stockSoloEntries) {
      const loaded = loadBuildSpec(entry.spec, {
        teamName: partyTeamName,
        useCompiler,
        actionMode: 'fallback',
      });
      const baseClass = entry.spec.identity.baseClass;
      stockBaselineByClass.set(baseClass, { name: entry.spec.name, snapshot: loaded.snapshot });

      const twinEnemy = withUniqueMemberIds([loaded.snapshot], '_twin', enemyTeamName);
      rawCells.push(
        runSnapshotCell({
          buildId: entry.buildId,
          buildName: entry.spec.name,
          kind: 'stock_solo',
          baseClass,
          level: entry.spec.identity.level,
          encounter: 'evil_twins',
          enemyLabel: `1x ${entry.spec.name}`,
          partyTeamName,
          enemyTeamName,
          partyMembers: [loaded.snapshot],
          enemyMembers: twinEnemy,
          iterations,
          seed,
          verbose,
        }),
      );

      if (nonElite11Snapshot && level11Monsters.nonEliteName) {
        rawCells.push(
          runSnapshotCell({
            buildId: entry.buildId,
            buildName: entry.spec.name,
            kind: 'stock_solo',
            baseClass,
            level: entry.spec.identity.level,
            encounter: 'solo_non_elite',
            enemyLabel: `1x ${level11Monsters.nonEliteName}`,
            partyTeamName,
            enemyTeamName,
            partyMembers: [loaded.snapshot],
            enemyMembers: [nonElite11Snapshot],
            iterations,
            seed,
            verbose,
          }),
        );
      }

      if (elite11Snapshot && level11Monsters.eliteName) {
        rawCells.push(
          runSnapshotCell({
            buildId: entry.buildId,
            buildName: entry.spec.name,
            kind: 'stock_solo',
            baseClass,
            level: entry.spec.identity.level,
            encounter: 'solo_elite',
            enemyLabel: `1x ${level11Monsters.eliteName}`,
            partyTeamName,
            enemyTeamName,
            partyMembers: [loaded.snapshot],
            enemyMembers: [elite11Snapshot],
            iterations,
            seed,
            verbose,
          }),
        );
      }
    }

    const outlierEntries = loadOutlierBuildFiles(buildsDir);
    for (const entry of outlierEntries) {
      const loaded = loadBuildSpec(entry.spec, {
        teamName: partyTeamName,
        useCompiler,
        actionMode: 'fallback',
      });
      const baseClass = entry.spec.identity.baseClass;
      const baseline = stockBaselineByClass.get(baseClass);
      const twinEnemy = baseline
        ? withUniqueMemberIds([baseline.snapshot], '_twin', enemyTeamName)
        : withUniqueMemberIds([loaded.snapshot], '_twin', enemyTeamName);
      const twinLabel = baseline ? `1x ${baseline.name}` : `1x ${entry.spec.name}`;

      rawCells.push(
        runSnapshotCell({
          buildId: entry.buildId,
          buildName: entry.spec.name,
          kind: 'outlier_solo',
          baseClass,
          level: entry.spec.identity.level,
          encounter: 'evil_twins',
          enemyLabel: twinLabel,
          partyTeamName,
          enemyTeamName,
          partyMembers: [loaded.snapshot],
          enemyMembers: twinEnemy,
          iterations,
          seed,
          verbose,
        }),
      );

      if (nonElite11Snapshot && level11Monsters.nonEliteName) {
        rawCells.push(
          runSnapshotCell({
            buildId: entry.buildId,
            buildName: entry.spec.name,
            kind: 'outlier_solo',
            baseClass,
            level: entry.spec.identity.level,
            encounter: 'solo_non_elite',
            enemyLabel: `1x ${level11Monsters.nonEliteName}`,
            partyTeamName,
            enemyTeamName,
            partyMembers: [loaded.snapshot],
            enemyMembers: [nonElite11Snapshot],
            iterations,
            seed,
            verbose,
          }),
        );
      }

      if (elite11Snapshot && level11Monsters.eliteName) {
        rawCells.push(
          runSnapshotCell({
            buildId: entry.buildId,
            buildName: entry.spec.name,
            kind: 'outlier_solo',
            baseClass,
            level: entry.spec.identity.level,
            encounter: 'solo_elite',
            enemyLabel: `1x ${level11Monsters.eliteName}`,
            partyTeamName,
            enemyTeamName,
            partyMembers: [loaded.snapshot],
            enemyMembers: [elite11Snapshot],
            iterations,
            seed,
            verbose,
          }),
        );
      }
    }
  }

  const cells = classifyOutliers(rawCells, thresholds);
  const outliers = cells.filter((c) => c.flags.length > 0);
  const durationMs = Date.now() - startMs;

  return {
    seed,
    iterations,
    levels,
    thresholds,
    useCompiler,
    durationMs,
    warnings,
    cells,
    outliers,
  };
}

function fmtRatio(ratio: number | undefined): string {
  return ratio === undefined ? '-' : `${ratio.toFixed(2)}x`;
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
    `- Levels: \`${report.levels.join(', ')}\``,
    `- Pipeline: \`${report.useCompiler ? 'compiler' : 'legacy'}\``,
    `- Thresholds: high DPR >= \`${report.thresholds.highDprRatio}\`, severe DPR >= \`${report.thresholds.severeDprRatio}\`, fast kill <= \`${report.thresholds.fastTtkRatio}\``,
    `- Cells: \`${report.cells.length}\` | Flagged outlier cells: \`${report.outliers.length}\``,
    `- Runtime: \`${(report.durationMs / 1000).toFixed(2)}s\``,
    '',
  ];

  if (report.warnings.length > 0) {
    lines.push('## Warnings', '');
    for (const warning of report.warnings) {
      lines.push(`- ${warning}`);
    }
    lines.push('');
  }

  lines.push(
    '## Matrix Results',
    '',
    '| Build | Kind | Lvl | Encounter | Enemy | Win% | Avg Turns | DPR | DPR Ratio | TTK Ratio | Flags |',
    '| :--- | :--- | ---: | :--- | :--- | ---: | ---: | ---: | ---: | ---: | :--- |',
  );

  for (const cell of report.cells) {
    const flagText = cell.flags.length > 0 ? cell.flags.map((f) => f.kind).join(', ') : '-';
    lines.push(
      `| ${cell.buildName} | ${cell.kind} | ${cell.level} | ${cell.encounter} | ${cell.enemyLabel} | ${cell.winRate.toFixed(1)}% | ${cell.turns.average.toFixed(2)} | ${cell.dpr.totalDamage.toFixed(2)} | ${fmtRatio(cell.dprRatioVsBaseline)} | ${fmtRatio(cell.ttkRatioVsBaseline)} | ${flagText} |`,
    );
  }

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
