import { withLoadedBuild } from '@src/builds/build_loader';
import type { BuildCombatState } from '@src/builds/build_spec_types';
import { stockCharacterToBuildSpec } from '@src/builds/creature_to_build_spec';
import { readBuildFile } from '@src/builds/read_build_file';
import type { Creature } from '@src/character_sheet/creature';
import { StockCharacters } from '@src/character_sheet/stock_characters';
import { buildSnapshotForCreature } from '@src/combat/combat_scenario';
import { explainCreatureAttacks } from '@src/scripts/explain_monster';
import cli from 'commander';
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

async function main() {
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
    .option('-c, --character <name>', 'Stock character name (e.g. "Sorcerer 4" or "Fighter 1")')
    .option('--class <string>', 'Filter stock character by class (e.g. "sorcerer")', 'sorcerer')
    .option('-l, --level <number>', 'Filter stock character by level (e.g. 4)', (val) =>
      parseInt(val, 10),
    )
    .parse(process.argv);

  const verbose = Boolean(cli.verbose);
  const legacyAttacks = Boolean(cli.legacyAttacks);

  if (cli.build) {
    const rawState = String(cli.combatState).trim();
    if (rawState !== 'baseline' && rawState !== 'in_combat') {
      console.error(`Invalid --combat-state "${rawState}". Expected "baseline" or "in_combat".`);
      process.exit(1);
    }
    explainBuildFile(cli.build, {
      combatState: rawState,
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
  } else if (cli.level !== undefined) {
    const className = cli.class.charAt(0).toUpperCase() + cli.class.slice(1).toLowerCase();
    targetName = `${className} ${cli.level}`;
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
