import * as fs from 'fs';
import * as path from 'path';
import cli from 'commander';
import type { BuildFeatChoice } from '@src/builds/build_spec_types';
import {
  DEFAULT_MAX_COMBINATIONS,
  expandComponentCombinations,
  getAllAbilitySources,
  getAllAttributePairs,
  getAllWeaponGroupLoadouts,
  type ComponentCombinationOptions,
  type WeaponLoadout,
} from '@src/builds/components/combinations';
import { listComponentOptions } from '@src/builds/components/compose';
import { STOCK_CLASS_NAMES } from '@src/builds/components/registry';
import type { ArmorTier, StockClass } from '@src/builds/components/types';
import type { RiseAttribute, RiseMonsterRole } from '@src/character_sheet/rise_data';
import type { ClassArchetype } from '@src/classes/types';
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
import type { CanonicalWeaponName } from '@src/monsters/weapons';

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

/**
 * Parses a single archetype tuple token:
 * - `'default'` or `''` -> `[]`
 * - `'A'` -> `['A']`
 * - `'A+B'` -> `['A', 'B']`
 * - `'A+B+C'` -> `['A', 'B', 'C']`
 */
export function parseArchetypeTuple(raw: string): ClassArchetype[] {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toLowerCase() === 'default') {
    return [];
  }
  const parts = trimmed
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length > 3) {
    throw new Error(
      `Invalid archetype tuple "${raw}": expected at most 3 archetypes separated by '+'.`,
    );
  }
  return parts as ClassArchetype[];
}

function parseAttributesList(raw: string): Array<[RiseAttribute, RiseAttribute]> {
  const pairs = raw
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean);
  if (pairs.length === 0) {
    throw new Error(`Invalid --attributes value "${raw}". Expected e.g. "strength,constitution".`);
  }
  return pairs.map((pair) => {
    const attrs = pair
      .split(',')
      .map((a) => a.trim().toLowerCase())
      .filter(Boolean);
    if (attrs.length !== 2) {
      throw new Error(
        `Invalid attribute pair "${pair}". Expected exactly two comma-separated attributes (e.g. "strength,constitution").`,
      );
    }
    return [attrs[0] as RiseAttribute, attrs[1] as RiseAttribute];
  });
}

function parseCsvList(raw: string): string[] {
  return raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

function parseWeaponGroups(raw: string): WeaponLoadout[] {
  return raw
    .split(';')
    .map((group) => group.trim())
    .filter(Boolean)
    .map((group) => ({
      weapons: group.toLowerCase() === 'none' ? [] : (parseCsvList(group) as CanonicalWeaponName[]),
    }));
}

function parseFeatGroups(raw: string): BuildFeatChoice[][] {
  return raw
    .split(';')
    .map((group) => group.trim())
    .filter(Boolean)
    .map((group) =>
      group.toLowerCase() === 'none' ? [] : parseCsvList(group).map((name) => ({ name })),
    );
}

function isAllToken(raw: string): boolean {
  return raw.trim().toLowerCase() === 'all';
}

export function hasComponentCombinationFlag(flags: {
  classes?: unknown;
  attributes?: unknown;
  archetypes?: unknown;
  bodyArmor?: unknown;
  shield?: unknown;
  weapons?: unknown;
  abilities?: unknown;
  feats?: unknown;
}): boolean {
  return Boolean(
    flags.classes !== undefined ||
    flags.attributes !== undefined ||
    flags.archetypes !== undefined ||
    flags.bodyArmor !== undefined ||
    flags.shield !== undefined ||
    flags.weapons !== undefined ||
    flags.abilities !== undefined ||
    flags.feats !== undefined,
  );
}

export function parseComponentCombinationFlags(
  flags: {
    classes?: string;
    attributes?: string;
    archetypes?: string;
    bodyArmor?: string;
    shield?: string;
    weapons?: string;
    abilities?: string;
    feats?: string;
    maxCombinations?: number;
  },
  levels: readonly number[],
): ComponentCombinationOptions {
  if (flags.feats !== undefined && isAllToken(flags.feats)) {
    throw new Error(
      '--feats "all" is not supported because feats do not yet have a registered component list.',
    );
  }

  const classes =
    flags.classes !== undefined
      ? isAllToken(flags.classes)
        ? [...STOCK_CLASS_NAMES]
        : (parseCsvList(flags.classes).map((c) => c.toLowerCase()) as StockClass[])
      : undefined;
  if (classes) {
    for (const cls of classes) {
      if (!STOCK_CLASS_NAMES.includes(cls)) {
        throw new Error(
          `Unknown class "${cls}" in --classes. Expected one of: ${STOCK_CLASS_NAMES.join(', ')}, or "all".`,
        );
      }
    }
  }

  const allArmorTiers = listComponentOptions().armorTiers;

  return {
    classes,
    levels,
    focusAttributes:
      flags.attributes !== undefined
        ? isAllToken(flags.attributes)
          ? getAllAttributePairs()
          : parseAttributesList(flags.attributes)
        : undefined,
    archetypes:
      flags.archetypes !== undefined
        ? isAllToken(flags.archetypes)
          ? 'all'
          : parseCsvList(flags.archetypes).map(parseArchetypeTuple)
        : undefined,
    bodyArmor:
      flags.bodyArmor !== undefined
        ? isAllToken(flags.bodyArmor)
          ? [...allArmorTiers]
          : (parseCsvList(flags.bodyArmor) as ArmorTier[])
        : undefined,
    shield:
      flags.shield !== undefined
        ? isAllToken(flags.shield)
          ? [...allArmorTiers]
          : (parseCsvList(flags.shield) as ArmorTier[])
        : undefined,
    weapons:
      flags.weapons !== undefined
        ? isAllToken(flags.weapons)
          ? getAllWeaponGroupLoadouts()
          : parseWeaponGroups(flags.weapons)
        : undefined,
    abilities:
      flags.abilities !== undefined
        ? isAllToken(flags.abilities)
          ? getAllAbilitySources()
          : parseCsvList(flags.abilities)
        : undefined,
    feats: flags.feats ? parseFeatGroups(flags.feats) : undefined,
    maxCombinations: flags.maxCombinations,
  };
}

export function formatComponentList(): string {
  const opts = listComponentOptions();
  return [
    '# Available Composable Build Components',
    '',
    `- Classes (${opts.classes.length}): ${opts.classes.join(', ')}`,
    `- Focus attributes: ${opts.focusAttributes.join(', ')} (pair as attr1,attr2; separate multiple pairs with ';')`,
    `- Armor / shield tiers: ${opts.armorTiers.join(', ')}`,
    `- Combat styles (${opts.combatStyles.length}): ${opts.combatStyles.join(', ')}`,
    `- Mystic spheres (${opts.mysticSpheres.length}): ${opts.mysticSpheres.join(', ')}`,
    `- Special ability modes: generic_spells, none`,
    `- Standard archetype augments: ${Object.entries(opts.standardArchetypeAugments)
      .map(([arch, aug]) => `${arch}=${aug}`)
      .join(', ')}`,
    `- Weapons (${opts.weapons.length}): ${opts.weapons.join(', ')}`,
  ].join('\n');
}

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
    .option('--classes <csv>', 'Comma-separated stock classes for component combinations, or "all"')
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
      '--max-combinations <n>',
      'Maximum allowed component combination expansions',
      String(DEFAULT_MAX_COMBINATIONS),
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
  const maxCombinations = parsePositiveInt(String(cli.maxCombinations), '--max-combinations');

  const workers =
    cli.workers !== undefined ? parsePositiveInt(String(cli.workers), '--workers') : undefined;
  const sort = parseBenchmarkSort(String(cli.sort));
  const sortByBuild = Boolean(cli.sortByBuild);

  const combinationFlagValues = {
    classes: cli.classes !== undefined ? String(cli.classes) : undefined,
    attributes: cli.attributes !== undefined ? String(cli.attributes) : undefined,
    archetypes: cli.archetypes !== undefined ? String(cli.archetypes) : undefined,
    bodyArmor: cli.bodyArmor !== undefined ? String(cli.bodyArmor) : undefined,
    shield: cli.shield !== undefined ? String(cli.shield) : undefined,
    weapons: cli.weapons !== undefined ? String(cli.weapons) : undefined,
    abilities: cli.abilities !== undefined ? String(cli.abilities) : undefined,
    feats: cli.feats !== undefined ? String(cli.feats) : undefined,
    maxCombinations,
  };

  const componentSelections = hasComponentCombinationFlag(combinationFlagValues)
    ? expandComponentCombinations(
        parseComponentCombinationFlags(combinationFlagValues, levels ?? DEFAULT_LEVELS),
      )
    : undefined;

  const report = await runBenchmarkParallel({
    iterations,
    seed,
    buildGroups: cli.buildGroups
      ? cli.buildGroups.split(',').map((g: string) => g.trim())
      : undefined,
    levels,
    componentSelections,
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
