import * as fs from 'fs';
import * as path from 'path';
import cli from 'commander';
import type { RiseMonsterRole } from '@src/character_sheet/rise_data';
import { sortBenchmarkCells } from '@src/combat/benchmark/analysis';
import { buildMarkdownSummary } from '@src/combat/benchmark/report';
import { runBenchmarkParallel } from '@src/combat/benchmark/runner';
import {
  BENCHMARK_SORT_KEYS,
  DEFAULT_BENCHMARK_SORT,
  DEFAULT_LEVELS,
  DEFAULT_OUTLIER_THRESHOLDS,
  ENCOUNTER_KINDS,
  type BenchmarkSortKey,
  type EncounterKind,
} from '@src/combat/benchmark/types';
import { randomSeed } from '@src/combat/random_seed';
import { STOCK_MONSTER_ROLES } from '@src/monsters/stock_monsters';
import {
  formatComponentList,
  parseCombatState,
  parsePositiveInt,
  registerComponentCliOptions,
  resolveComponentSelectionsFromCli,
  resolveLevelsFromCli,
} from '@src/builds/component_cli_args';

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

export function parseBenchmarkSort(value: string): BenchmarkSortKey {
  const normalized = value.trim().toLowerCase() as BenchmarkSortKey;
  if (!BENCHMARK_SORT_KEYS.includes(normalized)) {
    throw new Error(
      `Invalid --sort value: "${value}". Expected one of: ${BENCHMARK_SORT_KEYS.join(', ')}.`,
    );
  }
  return normalized;
}

function parsePositiveFloat(value: string, flagName: string): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Invalid ${flagName} value: "${value}". Expected a positive number.`);
  }
  return parsed;
}

function writeFileWithDir(filePath: string, content: string): void {
  fs.mkdirSync(path.dirname(path.resolve(filePath)), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

async function main() {
  registerComponentCliOptions(
    cli
      .option('--iterations <n>', 'Iterations per combat cell', '200')
      .option('--seed <n>', 'Deterministic RNG seed')
      .option('--build-groups <buildGroups>', 'custom, stock, or outliers')
      .option('--encounter <kind>', `Encounter kind to run (${ENCOUNTER_KINDS.join(', ')})`)
      .option(
        '--monster-role <role>',
        'Stock monster role (brute, leader, skirmisher, sniper, warrior, or all). Omit for standard monster party + elite leader',
      )
      .option('--out-json <path>', 'Write full JSON benchmark report to file')
      .option('--out-md <path>', 'Write Markdown summary report to file')
      .option(
        '--high-dpr-ratio <n>',
        'DPR ratio threshold for high_dpr flag',
        String(DEFAULT_OUTLIER_THRESHOLDS.highDprRatio),
      )
      .option(
        '--severe-dpr-ratio <n>',
        'DPR ratio threshold for severe_dpr flag',
        String(DEFAULT_OUTLIER_THRESHOLDS.severeDprRatio),
      )
      .option(
        '--fast-ttk-ratio <n>',
        'TTK ratio threshold for fast_kill flag',
        String(DEFAULT_OUTLIER_THRESHOLDS.fastTtkRatio),
      )
      .option('--workers <n>', 'Worker threads for parallel cell simulation (default: auto)')
      .option(
        '--sort <key>',
        'Sort order: build, dpr, winrate, accuracy, or cv',
        DEFAULT_BENCHMARK_SORT,
      )
      .option(
        '--sort-by-build',
        'Average metric values per (build, level) so fights stay clustered together',
        false,
      )
      .option(
        '--combat-state <state>',
        'Combat state for build evaluation (baseline or in_combat)',
        'in_combat',
      )
      .option(
        '--passive-only',
        'Load builds with passive effects only (strip active/non-default actions)',
        false,
      )
      .option('-v, --verbose', 'Enable verbose combat logging', false),
  ).parse(process.argv);

  if (cli.listComponents) {
    console.log(formatComponentList());
    return;
  }

  const iterations = parsePositiveInt(String(cli.iterations), '--iterations');
  const seed = cli.seed ? parsePositiveInt(String(cli.seed), '--seed') : randomSeed();
  const levels = resolveLevelsFromCli(cli);
  const encounter =
    cli.encounter !== undefined ? parseEncounterKind(String(cli.encounter)) : undefined;
  const monsterRoles =
    cli.monsterRole !== undefined ? parseMonsterRoles(String(cli.monsterRole)) : undefined;
  const highDprRatio = parsePositiveFloat(String(cli.highDprRatio), '--high-dpr-ratio');
  const severeDprRatio = parsePositiveFloat(String(cli.severeDprRatio), '--severe-dpr-ratio');
  const fastTtkRatio = parsePositiveFloat(String(cli.fastTtkRatio), '--fast-ttk-ratio');

  const workers =
    cli.workers !== undefined ? parsePositiveInt(String(cli.workers), '--workers') : undefined;
  const sort = parseBenchmarkSort(String(cli.sort));
  const sortByBuild = Boolean(cli.sortByBuild);

  const combatState = parseCombatState(String(cli.combatState));
  const passiveOnly = Boolean(cli.passiveOnly);

  const componentSelections = resolveComponentSelectionsFromCli(cli, levels ?? DEFAULT_LEVELS);

  const report = await runBenchmarkParallel({
    iterations,
    seed,
    buildGroups: cli.buildGroups
      ? cli.buildGroups.split(',').map((g: string) => g.trim())
      : undefined,
    levels,
    componentSelections,
    combatState,
    passiveOnly,
    encounter,
    monsterRoles,
    thresholds: {
      highDprRatio,
      severeDprRatio,
      fastTtkRatio,
    },
    verbose: Boolean(cli.verbose),
    workers,
  });

  const sortedReport = {
    ...report,
    cells: sortBenchmarkCells(report.cells, sort, sortByBuild),
  };
  const markdown = buildMarkdownSummary(sortedReport);
  console.log(markdown);

  if (cli.outJson) {
    writeFileWithDir(String(cli.outJson), JSON.stringify(sortedReport, null, 2));
  }
  if (cli.outMd) {
    writeFileWithDir(String(cli.outMd), markdown);
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
