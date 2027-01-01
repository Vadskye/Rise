import { withLoadedBuild } from '@src/builds/build_loader';
import { parseBuildSpec } from '@src/builds/build_validator';
import type { BuildCombatState } from '@src/builds/build_spec_types';
import type { ComponentCombinationEntry } from '@src/builds/components/combinations';
import { stockCharacterToBuildSpec } from '@src/builds/creature_to_build_spec';
import { readBuildFile } from '@src/builds/read_build_file';
import type { Creature } from '@src/character_sheet/creature';
import { StockCharacters } from '@src/character_sheet/stock_characters';
import { formatBuildName } from '@src/combat/benchmark/report';
import { DEFAULT_LEVELS } from '@src/combat/benchmark/types';
import { buildSnapshotForCreature } from '@src/combat/combat_scenario';
import { explainCreatureAttacks } from '@src/scripts/explain_monster';
import cli from 'commander';
import {
  formatComponentList,
  registerComponentCliOptions,
  resolveComponentSelectionsFromCli,
  resolveLevelsFromCli,
} from '@src/builds/component_cli_args';
import {
  formatBuildDiagnosticsLines,
  formatCharacterReportLines,
  type BuildExplainContext,
  type ExplainCharacterOptions,
} from './explain_character_formatters';

export type { BuildExplainContext, ExplainCharacterOptions };

export function explainCharacter(creature: Creature, options: ExplainCharacterOptions = {}): void {
  const combatant =
    options.combatant ??
    options.buildContext?.combatant ??
    buildSnapshotForCreature(creature, 'Party');

  for (const line of formatCharacterReportLines(creature, combatant, options)) {
    console.log(line);
  }

  if (options.legacyAttacks) {
    console.log('\n--- Legacy Creature Attack Breakdown ---');
    explainCreatureAttacks(creature);
  }

  console.log('');
}

export function explainBuildFile(
  buildPath: string,
  options: { combatState?: BuildCombatState; verbose?: boolean; legacyAttacks?: boolean } = {},
): void {
  const combatState = options.combatState ?? 'in_combat';
  const entry = readBuildFile(buildPath, { throwOnError: false });

  if (!entry.spec) {
    console.error(`Failed to parse build file "${entry.filePath}":`);
    for (const line of formatBuildDiagnosticsLines(
      entry.diagnostics,
      false,
      Boolean(options.verbose),
    )) {
      console.log(line);
    }
    process.exit(1);
  }

  withLoadedBuild(
    entry.spec,
    {
      combatState,
      throwOnError: false,
      initialDiagnostics: entry.diagnostics,
    },
    ({ creature, loaded, compiled }) => {
      explainCharacter(creature, {
        label: `Compiled Build Character (${combatState})`,
        verbose: Boolean(options.verbose),
        legacyAttacks: Boolean(options.legacyAttacks),
        buildContext: {
          spec: loaded.spec,
          diagnostics: loaded.diagnostics,
          parityDiffs: loaded.parityDiffs,
          combatant: loaded.snapshot,
          augmentMetadata: loaded.augmentMetadata,
          compiled,
          combatState,
        },
      });
    },
  );
}

function parseCombatState(raw: string): BuildCombatState {
  const trimmed = raw.trim();
  if (trimmed !== 'baseline' && trimmed !== 'in_combat') {
    throw new Error(`Invalid --combat-state "${trimmed}". Expected "baseline" or "in_combat".`);
  }
  return trimmed;
}

export function explainComponentEntry(
  entry: ComponentCombinationEntry,
  options: { combatState?: BuildCombatState; verbose?: boolean; legacyAttacks?: boolean } = {},
): void {
  const combatState = options.combatState ?? 'in_combat';
  const buildName = entry.selection.name ?? formatBuildName(entry.selection);
  const parsed = parseBuildSpec(entry.draft);
  const initialDiagnostics = [...entry.warnings, ...parsed.diagnostics];

  if (!parsed.spec) {
    console.error(`Failed to parse component build "${buildName}":`);
    for (const line of formatBuildDiagnosticsLines(
      initialDiagnostics,
      false,
      Boolean(options.verbose),
    )) {
      console.log(line);
    }
    process.exit(1);
  }

  withLoadedBuild(
    parsed.spec,
    {
      combatState,
      throwOnError: false,
      initialDiagnostics,
    },
    ({ creature, loaded, compiled }) => {
      explainCharacter(creature, {
        label: `Component Build: ${buildName} (${combatState})`,
        verbose: Boolean(options.verbose),
        legacyAttacks: Boolean(options.legacyAttacks),
        buildContext: {
          spec: loaded.spec,
          diagnostics: loaded.diagnostics,
          parityDiffs: loaded.parityDiffs,
          combatant: loaded.snapshot,
          augmentMetadata: loaded.augmentMetadata,
          compiled,
          combatState,
        },
      });
    },
  );
}

async function main() {
  registerComponentCliOptions(
    cli
      .option('-b, --build <path>', 'Path to a character build JSON file (e.g. custom/sevrin.json)')
      .option(
        '--combat-state <state>',
        'Combat state for build evaluation (baseline or in_combat)',
        'in_combat',
      )
      .option(
        '-v, --verbose',
        'Show verbose sheetSnapshot, modifier, diagnostic, and compiler details',
      )
      .option('--legacy-attacks', 'Include legacy explainCreatureAttacks breakdown')
      .option('-c, --character <name>', 'Stock character name (e.g. "Sorcerer 4" or "Fighter 1")'),
  ).parse(process.argv);

  if (cli.listComponents) {
    console.log(formatComponentList());
    return;
  }

  const verbose = Boolean(cli.verbose);
  const legacyAttacks = Boolean(cli.legacyAttacks);

  const parsedLevels = resolveLevelsFromCli(cli);
  const hasExplicitComponentFlag = Boolean(
    cli.classes !== undefined ||
    cli.attribute !== undefined ||
    cli.attributes !== undefined ||
    cli.archetype !== undefined ||
    cli.archetypes !== undefined ||
    cli.bodyArmor !== undefined ||
    cli.shield !== undefined ||
    cli.weapon !== undefined ||
    cli.weapons !== undefined ||
    cli.ability !== undefined ||
    cli.abilities !== undefined ||
    cli.feat !== undefined ||
    cli.feats !== undefined ||
    cli.levels !== undefined,
  );
  const componentSelections = hasExplicitComponentFlag
    ? resolveComponentSelectionsFromCli(cli, parsedLevels ?? DEFAULT_LEVELS)
    : undefined;
  if (componentSelections) {
    const combatState = parseCombatState(String(cli.combatState));
    for (const entry of componentSelections) {
      explainComponentEntry(entry, { combatState, verbose, legacyAttacks });
    }
    return;
  }

  if (cli.build) {
    const combatState = parseCombatState(String(cli.combatState));
    explainBuildFile(cli.build, {
      combatState,
      verbose,
      legacyAttacks,
    });
    return;
  }

  const stock = new StockCharacters();
  stock.addAllCharacters();

  let targetName: string;
  if (cli.character) {
    targetName = cli.character;
  } else if (parsedLevels !== undefined && parsedLevels.length > 0) {
    const rawClass = cli.class !== undefined ? String(cli.class) : 'sorcerer';
    const className = rawClass.charAt(0).toUpperCase() + rawClass.slice(1).toLowerCase();
    targetName = `${className} ${parsedLevels[0]}`;
  } else {
    cli.help();
    return;
  }

  if (!stock.hasCharacter(targetName)) {
    console.error(`Character "${targetName}" not found in stock characters.`);
    process.exit(1);
  }

  const spec = stockCharacterToBuildSpec(stock, targetName, {
    includeSheetSnapshot: false,
    source: 'stock',
  });
  withLoadedBuild(
    spec,
    {
      combatState: 'in_combat',
      throwOnError: false,
      strict: false,
    },
    ({ creature, loaded, compiled }) => {
      explainCharacter(creature, {
        label: 'Stock Character (compiler)',
        combatant: loaded.snapshot,
        verbose,
        legacyAttacks,
        buildContext: {
          spec: loaded.spec,
          diagnostics: loaded.diagnostics,
          parityDiffs: loaded.parityDiffs,
          combatant: loaded.snapshot,
          augmentMetadata: loaded.augmentMetadata,
          compiled,
          combatState: 'in_combat',
        },
      });
    },
  );
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
