import * as fs from 'fs';
import * as path from 'path';
import cli from 'commander';
import {
  DEFAULT_MAX_MATRIX_CELLS,
  expandComponentMatrix,
  formatComponentList,
  hasComponentMatrixFlag,
  parseComponentMatrixFlags,
} from '@src/builds/components/matrix';
import {
  buildMarkdownSummary,
  DEFAULT_BALANCE_SORT,
  DEFAULT_LEVELS,
  DEFAULT_OUTLIER_THRESHOLDS,
  ENCOUNTER_KINDS,
  parseBalanceSort,
  parseEncounterKind,
  parseMonsterRoles,
  runBalanceMatrixParallel,
  sortBalanceCells,
} from './balance_diagnostics';
import { randomSeed } from '@src/combat/random_seed';

function parseLevelsCsv(value: string): number[] {
  const levels = value
    .split(',')
    .map((part) => Number(part.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
  if (levels.length === 0) {
    throw new Error(`Invalid --levels value: "${value}". Expected comma-separated integers.`);
  }
  return levels;
}

function parsePositiveInt(value: string, flagName: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`Invalid ${flagName} value: "${value}". Expected a positive integer.`);
  }
  return parsed;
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
  cli
    .option('--iterations <n>', 'Iterations per combat cell', '200')
    .option('--seed <n>', 'Deterministic RNG seed')
    .option('--build-groups <buildGroups>', 'custom, stock, or outliers')
    .option('--levels <csv>', 'Comma-separated party benchmark levels')
    .option('--encounter <kind>', `Encounter kind to run (${ENCOUNTER_KINDS.join(', ')})`)
    .option(
      '--monster-role <role>',
      'Stock monster role (brute, leader, skirmisher, sniper, warrior, or all). Omit for standard monster party + elite leader',
    )
    .option('--out-json <path>', 'Write full JSON matrix report to file')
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
      DEFAULT_BALANCE_SORT,
    )
    .option(
      '--sort-by-build',
      'Average metric values per (build, level) so fights stay clustered together',
      false,
    )
    .option('--classes <csv>', 'Comma-separated stock classes for component matrix, or "all"')
    .option(
      '--attributes <pairs>',
      'Attribute focus pairs e.g. "strength,constitution;dexterity,willpower", or "all"',
    )
    .option('--archetypes <csv>', 'Archetype tuples (default, A, A+B, A+B+C), or "all"')
    .option('--body-armor <csv>', 'Body armor tiers (none,light,medium,heavy), or "all"')
    .option('--shield <csv>', 'Shield tiers (none,light,medium,heavy), or "all"')
    .option('--weapons <groups>', 'Weapon groups separated by ";" (e.g. "greataxe;none"), or "all"')
    .option(
      '--abilities <csv>',
      'Comma-separated combat styles, mystic spheres, generic_spells, none, or "all"',
    )
    .option('--feats <groups>', 'Feat groups separated by ";"')
    .option('--list-components', 'Print available composable build components and exit', false)
    .option(
      '--max-cells <n>',
      'Maximum allowed component matrix expansion cells',
      String(DEFAULT_MAX_MATRIX_CELLS),
    )
    .option('-v, --verbose', 'Enable verbose combat logging', false)
    .parse(process.argv);

  if (cli.listComponents) {
    console.log(formatComponentList());
    return;
  }

  const iterations = parsePositiveInt(String(cli.iterations), '--iterations');
  const seed = cli.seed ? parsePositiveInt(String(cli.seed), '--seed') : randomSeed();
  const levels = cli.levels && parseLevelsCsv(String(cli.levels));
  const encounter =
    cli.encounter !== undefined ? parseEncounterKind(String(cli.encounter)) : undefined;
  const monsterRoles =
    cli.monsterRole !== undefined ? parseMonsterRoles(String(cli.monsterRole)) : undefined;
  const highDprRatio = parsePositiveFloat(String(cli.highDprRatio), '--high-dpr-ratio');
  const severeDprRatio = parsePositiveFloat(String(cli.severeDprRatio), '--severe-dpr-ratio');
  const fastTtkRatio = parsePositiveFloat(String(cli.fastTtkRatio), '--fast-ttk-ratio');
  const maxCells = parsePositiveInt(String(cli.maxCells), '--max-cells');

  const workers =
    cli.workers !== undefined ? parsePositiveInt(String(cli.workers), '--workers') : undefined;
  const sort = parseBalanceSort(String(cli.sort));
  const sortByBuild = Boolean(cli.sortByBuild);

  const matrixFlagValues = {
    classes: cli.classes !== undefined ? String(cli.classes) : undefined,
    focus: cli.attributes !== undefined ? String(cli.attributes) : undefined,
    archetypes: cli.archetypes !== undefined ? String(cli.archetypes) : undefined,
    bodyArmor: cli.bodyArmor !== undefined ? String(cli.bodyArmor) : undefined,
    shield: cli.shield !== undefined ? String(cli.shield) : undefined,
    weapons: cli.weapons !== undefined ? String(cli.weapons) : undefined,
    abilities: cli.abilities !== undefined ? String(cli.abilities) : undefined,
    feats: cli.feats !== undefined ? String(cli.feats) : undefined,
    maxCells,
  };

  const matrixSpecs = hasComponentMatrixFlag(matrixFlagValues)
    ? expandComponentMatrix(parseComponentMatrixFlags(matrixFlagValues, levels ?? DEFAULT_LEVELS))
    : undefined;

  const report = await runBalanceMatrixParallel({
    iterations,
    seed,
    buildGroups: cli.buildGroups
      ? cli.buildGroups.split(',').map((g: string) => g.trim())
      : undefined,
    levels,
    matrixSpecs,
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
    cells: sortBalanceCells(report.cells, sort, sortByBuild),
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
