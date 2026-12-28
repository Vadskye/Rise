import * as fs from 'node:fs';
import * as path from 'node:path';
import cli from 'commander';
import { loadBuildSpec } from '../builds/build_loader';
import type {
  BuildCompileSummary,
  BuildDiagnostic,
  LoadedBuild,
  ParityDiffEntry,
} from '../builds/build_spec_types';
import { stockCharacterToBuildSpec } from '../builds/creature_to_build_spec';
import { Creature } from '../character_sheet/creature';
import { StockCharacters } from '../character_sheet/stock_characters';
import {
  buildSnapshotForCreature,
  cloneMonster,
  CombatScenario,
  loadAllMonsters,
  type CombatSimulationResult,
} from '../combat/combat_scenario';
import type { CombatantSnapshot } from '../combat/combat_types';

interface SimulateFightOptions {
  team1?: string;
  team2?: string;
  build1?: string;
  build2?: string;
  iterations: number;
  verbose: boolean;
  seed?: number;
  strict: boolean;
  legacy: boolean;
}

export interface ResolvedSide {
  readonly displayName: string;
  readonly snapshot: CombatantSnapshot;
  readonly loaded?: LoadedBuild;
  readonly isMonster?: boolean;
}

export function formatCompileSummary(summary: BuildCompileSummary): string {
  const base = `Compiler: ${summary.compiledActions} compiled, ${summary.fallbackActions} fallback, ${summary.droppedActions} dropped`;
  const hatchCount = summary.escapeHatchUnitKeys.length;
  if (hatchCount === 0) {
    return base;
  }
  const label = hatchCount === 1 ? 'escape hatch' : 'escape hatches';
  return `${base} (${hatchCount} ${label})`;
}

function formatDiagnostics(label: string, diagnostics: readonly BuildDiagnostic[]): void {
  if (diagnostics.length === 0) {
    return;
  }
  console.log(`[${label}] Diagnostics (${diagnostics.length}):`);
  for (const d of diagnostics) {
    const loc = d.path || '<root>';
    console.log(`  - ${d.severity.toUpperCase()} [${d.code}] ${loc}: ${d.message}`);
  }
}

function formatParityDiffs(label: string, parityDiffs: readonly ParityDiffEntry[]): void {
  if (parityDiffs.length === 0) {
    return;
  }
  console.log(`[${label}] Parity Diffs (${parityDiffs.length}):`);
  for (const diff of parityDiffs) {
    const sign = diff.delta >= 0 ? '+' : '';
    console.log(
      `  - ${diff.stat}: compiled=${diff.compiled} snapshot=${diff.snapshot} (delta=${sign}${diff.delta})`,
    );
  }
}

function loadBuildFromFile(filePath: string, teamName: string, legacy: boolean): LoadedBuild {
  const resolvedPath = path.resolve(process.cwd(), filePath);
  const rawText = fs.readFileSync(resolvedPath, 'utf8');
  const rawJson: unknown = JSON.parse(rawText);
  return loadBuildSpec(rawJson, {
    teamName,
    throwOnError: false,
    strict: false,
    useCompiler: !legacy,
  });
}

export function resolveSideSnapshot(params: {
  readonly sideLabel: string;
  readonly buildPath?: string;
  readonly teamName?: string;
  readonly stock: StockCharacters | null;
  readonly legacy: boolean;
}): ResolvedSide {
  const { sideLabel, buildPath, teamName, stock, legacy } = params;

  if (buildPath) {
    const loaded = loadBuildFromFile(buildPath, sideLabel, legacy);
    return { displayName: loaded.spec.name, snapshot: loaded.snapshot, loaded };
  }

  if (!teamName) {
    throw new Error(`Missing teamName or buildPath for ${sideLabel}.`);
  }

  if (!legacy && stock?.hasCharacter(teamName)) {
    const spec = stockCharacterToBuildSpec(stock, teamName);
    const loaded = loadBuildSpec(spec, {
      teamName: sideLabel,
      throwOnError: false,
      strict: false,
      useCompiler: true,
    });
    return { displayName: teamName, snapshot: loaded.snapshot, loaded };
  }

  if (!legacy) {
    let monster: Creature;
    try {
      monster = cloneMonster(teamName);
    } catch {
      throw new Error(`Could not find character or monster named "${teamName}"`);
    }
    return {
      displayName: teamName,
      snapshot: buildSnapshotForCreature(monster, sideLabel),
      isMonster: true,
    };
  }

  const creature = resolveCreature(teamName, stock!);
  return {
    displayName: teamName,
    snapshot: buildSnapshotForCreature(creature, sideLabel),
  };
}

function printResults(result: CombatSimulationResult): void {
  console.log('--- Results ---');
  console.log(`Average Turns: ${result.averageTurns.toFixed(2)}`);
  for (const name in result.winRates) {
    const parts = [
      `${name} Win Rate: ${result.winRates[name].toFixed(2)}%`,
      `Avg HP Remaining: ${result.averageHpPercentRemaining[name].toFixed(2)}%`,
      `Hit Rate: ${result.averageHitRates[name].toFixed(2)}%`,
    ];
    const vitalWounds = result.averageVitalWoundsByTeam?.[name];
    if (vitalWounds !== undefined) {
      parts.push(`Avg Vital Wounds: ${vitalWounds.toFixed(2)}`);
    }
    const dpr = result.averageDprByTeam?.[name];
    if (dpr !== undefined) {
      parts.push(`DPR: ${dpr.totalDamage.toFixed(2)}`);
    }
    console.log(parts.join(' | '));
  }
}

async function main({
  team1,
  team2,
  build1,
  build2,
  iterations,
  verbose,
  seed,
  strict,
  legacy,
}: SimulateFightOptions): Promise<void> {
  const useSnapshots = Boolean(build1 || build2 || !legacy);

  if (useSnapshots) {
    const stock = !build1 || !build2 ? new StockCharacters() : null;
    if (stock) {
      stock.addAllCharacters();
      loadAllMonsters();
    }

    let hasErrors = false;
    let hasWarnings = false;

    const resolveAndReport = (
      sideLabel: string,
      buildPath: string | undefined,
      teamName: string | undefined,
    ): ResolvedSide => {
      const side = resolveSideSnapshot({ sideLabel, buildPath, teamName, stock, legacy });
      if (side.loaded) {
        const label = `${sideLabel}: ${side.loaded.spec.name}`;
        formatDiagnostics(label, side.loaded.diagnostics);
        formatParityDiffs(label, side.loaded.parityDiffs);
        if (side.loaded.compileSummary) {
          console.log(`[${label}] ${formatCompileSummary(side.loaded.compileSummary)}`);
        }
        if (side.loaded.diagnostics.some((d) => d.severity === 'error')) {
          hasErrors = true;
        }
        if (side.loaded.diagnostics.some((d) => d.severity === 'warning')) {
          hasWarnings = true;
        }
      } else if (side.isMonster) {
        console.log(`[${sideLabel}: ${side.displayName}] Monster: snapshot only (no BuildSpec).`);
      }
      return side;
    };

    const side1 = resolveAndReport('Team 1', build1, team1);
    const side2 = resolveAndReport('Team 2', build2, team2);

    if (hasErrors || (strict && hasWarnings)) {
      const reason = hasErrors ? 'errors' : 'warnings (--strict)';
      console.error(`Build validation failed with ${reason}.`);
      process.exit(1);
    }

    console.log(
      `Simulating fight between ${side1.displayName} and ${side2.displayName} for ${iterations} iterations...\n`,
    );

    const scenario = CombatScenario.fromSnapshots([
      { name: 'Team 1', members: [side1.snapshot] },
      { name: 'Team 2', members: [side2.snapshot] },
    ]);

    const result = scenario.simulate(
      iterations,
      verbose,
      seed !== undefined ? { seed } : undefined,
    );
    printResults(result);
    return;
  }

  const stock = new StockCharacters();
  stock.addAllCharacters();
  loadAllMonsters();

  const c1 = resolveCreature(team1!, stock);
  const c2 = resolveCreature(team2!, stock);

  console.log(`Simulating fight between ${team1} and ${team2} for ${iterations} iterations...\n`);

  const scenario = new CombatScenario([
    { name: 'Team 1', members: [c1] },
    { name: 'Team 2', members: [c2] },
  ]);

  const result = scenario.simulate(iterations, verbose, seed !== undefined ? { seed } : undefined);
  printResults(result);
}

function resolveCreature(name: string, stock: StockCharacters): Creature {
  let creature: Creature;
  if (stock.hasCharacter(name)) {
    creature = stock.getCharacter(name)!;
  } else {
    try {
      creature = cloneMonster(name);
      return creature; // Already cloned with unique name
    } catch {
      throw new Error(`Could not find character or monster named "${name}"`);
    }
  }

  // Clone stock character to ensure unique ID
  const uniqueId = Math.random().toString(36).substring(7);
  return creature.clone(`${name}_${uniqueId}`);
}

if (require.main === module) {
  cli
    .option('--team1 <name>', 'Name of character or monster for Team 1')
    .option('--team2 <name>', 'Name of character or monster for Team 2')
    .option('--build1 <path>', 'Path to CharacterBuildSpec JSON for Team 1')
    .option('--build2 <path>', 'Path to CharacterBuildSpec JSON for Team 2')
    .option('--iterations <number>', 'Number of iterations', (val) => parseInt(val, 10), 1000)
    .option('--seed <number>', 'RNG seed for deterministic simulations', (val) => parseInt(val, 10))
    .option('--strict', 'Exit with code 1 if any build diagnostic warnings are emitted')
    .option('--legacy', 'Use legacy *Modifiers() and regex-only action parsing')
    .option('--verbose', 'Enable verbose logging for the first fight')
    .parse(process.argv);

  const options = cli.opts();

  if (options.team1 && options.build1) {
    console.error('Error: --team1 and --build1 are mutually exclusive.');
    process.exit(1);
  }
  if (options.team2 && options.build2) {
    console.error('Error: --team2 and --build2 are mutually exclusive.');
    process.exit(1);
  }
  if ((!options.team1 && !options.build1) || (!options.team2 && !options.build2)) {
    console.error('Error: Each team requires either --teamN or --buildN.');
    cli.outputHelp();
    process.exit(1);
  }
  if (options.seed !== undefined && !Number.isFinite(options.seed)) {
    console.error('Error: --seed must be a finite number.');
    process.exit(1);
  }

  main({
    team1: options.team1,
    team2: options.team2,
    build1: options.build1,
    build2: options.build2,
    iterations: options.iterations,
    verbose: !!options.verbose,
    seed: options.seed,
    strict: !!options.strict,
    legacy: !!options.legacy,
  }).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
