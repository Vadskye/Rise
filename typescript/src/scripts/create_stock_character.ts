import cli from 'commander';
import type { NormalizedBuildDraft } from '@src/builds/build_spec_types';
import {
  DEFAULT_STOCK_BUILD_LEVEL,
  generateStockBuildSpecs,
  STOCK_CLASS_ARCHETYPES,
} from '@src/builds/creature_to_build_spec';

/**
 * Formats a normalized stock build spec as canonical LF JSON with 2-space indentation.
 */
export function formatStockBuildJson(spec: NormalizedBuildDraft): string {
  return `${JSON.stringify(spec, null, 2)}\n`;
}

function main(): void {
  const validClasses = Object.keys(STOCK_CLASS_ARCHETYPES).sort().join(', ');
  cli
    .option('--class <name>', `Standard class (${validClasses})`)
    .option('--level <n>', 'Character level', String(DEFAULT_STOCK_BUILD_LEVEL))
    .parse(process.argv);

  const rawClass = typeof cli.class === 'string' ? cli.class.trim().toLowerCase() : '';
  if (!rawClass) {
    throw new Error(`Missing required option --class <name>. Expected one of: ${validClasses}.`);
  }
  const rawLevel = String(cli.level ?? DEFAULT_STOCK_BUILD_LEVEL);
  const level = Number.parseInt(rawLevel, 10);
  if (!Number.isInteger(level) || level < 1) {
    throw new Error(`Invalid level '${rawLevel}'. Expected a positive integer.`);
  }

  const [spec] = generateStockBuildSpecs({ classes: [rawClass], level });
  process.stdout.write(formatStockBuildJson(spec));
}

if (require.main === module) {
  main();
}
