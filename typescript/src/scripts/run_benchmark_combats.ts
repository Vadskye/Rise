import * as fs from 'fs';
import * as path from 'path';
import cli from 'commander';
import {
  buildMarkdownSummary,
  DEFAULT_OUTLIER_THRESHOLDS,
  parseMonsterRoles,
  runBalanceMatrixParallel,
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
    .option('--legacy', 'Disable rules compiler and use legacy adapter pipeline', false)
    .option('-v, --verbose', 'Enable verbose combat logging', false)
    .parse(process.argv);

  const iterations = parsePositiveInt(String(cli.iterations), '--iterations');
  const seed = cli.seed ? parsePositiveInt(String(cli.seed), '--seed') : randomSeed();
  const levels = cli.levels && parseLevelsCsv(String(cli.levels));
  const monsterRoles =
    cli.monsterRole !== undefined ? parseMonsterRoles(String(cli.monsterRole)) : undefined;
  const highDprRatio = parsePositiveFloat(String(cli.highDprRatio), '--high-dpr-ratio');
  const severeDprRatio = parsePositiveFloat(String(cli.severeDprRatio), '--severe-dpr-ratio');
  const fastTtkRatio = parsePositiveFloat(String(cli.fastTtkRatio), '--fast-ttk-ratio');

  const workers =
    cli.workers !== undefined ? parsePositiveInt(String(cli.workers), '--workers') : undefined;

  const report = await runBalanceMatrixParallel({
    iterations,
    seed,
    buildGroups: cli.buildGroups
      ? cli.buildGroups.split(',').map((g: string) => g.trim())
      : undefined,
    levels,
    monsterRoles,
    thresholds: {
      highDprRatio,
      severeDprRatio,
      fastTtkRatio,
    },
    legacy: Boolean(cli.legacy),
    verbose: Boolean(cli.verbose),
    workers,
  });

  const markdown = buildMarkdownSummary(report);
  console.log(markdown);

  if (cli.outJson) {
    writeFileWithDir(String(cli.outJson), JSON.stringify(report, null, 2));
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
