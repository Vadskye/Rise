import { withBuiltCreature } from '@src/builds/build_loader';
import { diffSheetSnapshot } from '@src/builds/build_parity';
import type {
  BuildDiagnostic,
  CharacterBuildSpec,
  ParityDiffEntry,
} from '@src/builds/build_spec_types';
import { readBuildFile } from '@src/builds/read_build_file';
import { Creature } from '@src/character_sheet/creature';
import { StockCharacters } from '@src/character_sheet/stock_characters';
import type { CompiledBuildIR } from '@src/compiler/lower/ir';
import { explainCreatureAttacks } from '@src/scripts/explain_monster';
import cli from 'commander';

const ATTRIBUTE_NAMES = [
  'strength',
  'dexterity',
  'constitution',
  'intelligence',
  'perception',
  'willpower',
] as const;

export interface BuildExplainContext {
  readonly spec: CharacterBuildSpec;
  readonly diagnostics: readonly BuildDiagnostic[];
  readonly parityDiffs: readonly ParityDiffEntry[];
  readonly compiled?: CompiledBuildIR;
  readonly useCompiler: boolean;
}

export interface ExplainCharacterOptions {
  readonly label?: string;
  readonly buildContext?: BuildExplainContext;
}

function formatBuildMetadata(spec: CharacterBuildSpec): void {
  if (spec.identity.species) {
    console.log(`  Species: ${spec.identity.species}`);
  }
  console.log(`  Size: ${spec.identity.size}`);

  const activeArchetypes = spec.archetypes.filter((a) => a.archetype !== 'Blank' && a.rank >= 1);
  if (activeArchetypes.length > 0) {
    const formatted = activeArchetypes.map((a) => `${a.archetype} ${a.rank}`).join(', ');
    console.log(`  Archetypes: ${formatted}`);
  } else {
    console.log('  Archetypes: (none)');
  }

  if (spec.feats.length > 0) {
    const formatted = spec.feats
      .map((f) => (f.subChoice ? `${f.name} (${f.subChoice})` : f.name))
      .join(', ');
    console.log(`  Feats: ${formatted}`);
  } else {
    console.log('  Feats: (none)');
  }

  if (spec.equipment.bodyArmor) {
    console.log(`  Body Armor: ${spec.equipment.bodyArmor}`);
  }
  if (spec.equipment.shield) {
    console.log(`  Shield: ${spec.equipment.shield}`);
  }
  if (spec.equipment.weapons.length > 0) {
    console.log(`  Weapons: ${spec.equipment.weapons.join(', ')}`);
  }
}

function formatBuildDiagnostics(diagnostics: readonly BuildDiagnostic[]): void {
  console.log(`\n--- Build Diagnostics (${diagnostics.length}) ---`);
  if (diagnostics.length === 0) {
    console.log('  (none)');
    return;
  }
  for (const d of diagnostics) {
    const loc = d.path || '<root>';
    console.log(`  - ${d.severity.toUpperCase()} [${d.code}] ${loc}: ${d.message}`);
  }
}

function formatParityDiffs(
  spec: CharacterBuildSpec,
  parityDiffs: readonly ParityDiffEntry[],
): void {
  if (!spec.sheetSnapshot?.derivedStats) {
    return;
  }
  console.log(`\n--- Sheet Snapshot Parity Diffs (${parityDiffs.length}) ---`);
  if (parityDiffs.length === 0) {
    console.log('  (exact match)');
    return;
  }
  for (const diff of parityDiffs) {
    const sign = diff.delta >= 0 ? '+' : '';
    console.log(
      `  - ${diff.stat}: compiled=${diff.compiled} snapshot=${diff.snapshot} (delta=${sign}${diff.delta})`,
    );
  }
}

function formatCompilerSummary(ctx: BuildExplainContext): void {
  if (!ctx.useCompiler) {
    console.log('\n--- Compiler ---');
    console.log('  (disabled; legacy archetype modifiers used)');
    return;
  }

  const compiled = ctx.compiled;
  if (!compiled) {
    return;
  }

  const fallbacks = compiled.actionFallbacks ?? [];
  console.log('\n--- Compiler Summary ---');
  console.log(`  Passives      : ${compiled.passives.length}`);
  console.log(`  Actions       : ${compiled.actions.length}`);
  console.log(`  Fallbacks     : ${fallbacks.length}`);
  console.log(`  Escape hatches: ${compiled.escapeHatchUnitKeys.length}`);
  console.log(`  Excluded units: ${compiled.excludedUnitKeys.length}`);

  if (compiled.passives.length > 0) {
    console.log('  Compiled Passives:');
    for (const passive of compiled.passives) {
      const modKinds = passive.mods.map((m) => m.kind).join(', ');
      console.log(`    - ${passive.unitKey}: [${modKinds}]`);
    }
  }

  if (compiled.actions.length > 0) {
    console.log('  Compiled Actions:');
    for (const action of compiled.actions) {
      console.log(`    - ${action.name} (${action.unitKey})`);
    }
  }

  if (fallbacks.length > 0) {
    console.log('  Action Fallbacks:');
    for (const fb of fallbacks) {
      console.log(`    - ${fb.name} (${fb.status}: ${fb.reasonCode}): ${fb.message}`);
    }
  }

  if (compiled.escapeHatchUnitKeys.length > 0) {
    console.log('  Escape Hatch Units:');
    for (const key of compiled.escapeHatchUnitKeys) {
      console.log(`    - ${key}`);
    }
  }

  if (compiled.excludedUnitKeys.length > 0) {
    console.log('  Excluded Units:');
    for (const key of compiled.excludedUnitKeys) {
      console.log(`    - ${key}`);
    }
  }
}

export function explainCharacter(creature: Creature, options: ExplainCharacterOptions = {}) {
  const sheet = creature['sheet'];
  const label = options.label ?? (options.buildContext ? 'Build Character' : 'Character');

  console.log('='.repeat(80));
  console.log(` ${label}: ${creature.name} (Level ${creature.level} ${creature.base_class})`);
  console.log('='.repeat(80));

  console.log('\n--- Core ---');
  console.log(`  Monster: ${creature.is_monster}`);
  console.log(`  Elite: ${creature.elite}`);
  console.log(`  Monster Type: ${creature.monster_type}`);
  if (options.buildContext) {
    formatBuildMetadata(options.buildContext.spec);
  }

  // Attributes
  console.log('\n--- Attributes ---');
  for (const attr of ATTRIBUTE_NAMES) {
    const atCreation = Number(sheet.getPropertyValue(`${attr}_at_creation`) || 0);
    const levelScaling = Number(sheet.getPropertyValue(`${attr}_level_scaling`) || 0);
    const permMod = Number(sheet.getPropertyValue(`${attr}_permanent_modifier`) || 0);
    const total = Number(sheet.getPropertyValue(attr) || 0);
    console.log(
      `  ${attr.padEnd(14)}: ${total.toString().padStart(2)} (Creation: ${atCreation}, Level Scaling: ${levelScaling}, Perm Mod: ${permMod})`,
    );
  }

  // Power
  console.log('\n--- Power ---');
  const magPower = creature.magical_power;
  const magExp = sheet.getPropertyValue('magical_power_explanation') || '(none)';
  const magPermMod = Number(sheet.getPropertyValue('magical_power_permanent_modifier') || 0);
  const magAttunedMod = Number(sheet.getPropertyValue('magical_power_attuned_modifier') || 0);
  console.log(`  Magical Power  : ${magPower}`);
  console.log(`    Explanation  : ${magExp}`);
  console.log(
    `    Formula parts: half level = ${Math.floor(creature.level / 2)}, willpower = ${creature.willpower}`,
  );
  console.log(`    Perm Modifier: ${magPermMod}`);
  console.log(`    Attuned Mod  : ${magAttunedMod}`);

  const munPower = creature.mundane_power;
  const munExp = sheet.getPropertyValue('mundane_power_explanation') || '(none)';
  const munPermMod = Number(sheet.getPropertyValue('mundane_power_permanent_modifier') || 0);
  console.log(`  Mundane Power  : ${munPower}`);
  console.log(`    Explanation  : ${munExp}`);
  console.log(
    `    Formula parts: half level = ${Math.floor(creature.level / 2)}, strength = ${creature.strength}`,
  );
  console.log(`    Perm Modifier: ${munPermMod}`);

  // Defenses
  console.log('\n--- Defenses ---');
  console.log(
    `  Armor Defense  : ${creature.armor_defense} [${creature.armor_defense_explanation}]`,
  );
  console.log(`  Brawn Defense  : ${creature.brawn} [${creature.brawn_explanation}]`);
  console.log(`  Fortitude      : ${creature.fortitude} [${creature.fortitude_explanation}]`);
  console.log(`  Mental Defense : ${creature.mental} [${creature.mental_explanation}]`);
  console.log(`  Reflex Defense : ${creature.reflex} [${creature.reflex_explanation}]`);

  // Hit Points & Injury Point
  console.log('\n--- Hit Points & Injury Point ---');
  console.log(`  Hit Points     : ${creature.explainProperty('hit_points')}`);
  console.log(`  Injury Point   : ${creature.explainProperty('injury_point')}`);

  // Accuracy & Rank
  console.log('\n--- Core Accuracy & Rank ---');
  console.log(`  Base Accuracy      : ${creature.explainProperty('accuracy')}`);
  console.log(`  Brawling Accuracy  : ${creature.explainProperty('brawling_accuracy')}`);
  console.log(`  Character Rank     : ${creature.calculateRank()}`);

  // Attack Accuracy & Damage
  console.log('\n--- Attack Accuracy & Damage ---');
  explainCreatureAttacks(creature);

  // Repeating Custom Modifiers
  console.log('\n--- Repeating Modifier Rows Registered On Sheet ---');
  for (const modType of ['permanent', 'attuned', 'legacy', 'temporary'] as const) {
    const section = `repeating_${modType}modifiers`;
    const repSection = sheet.getRepeatingSection(section);
    const rowIds = repSection.getRowIds();
    console.log(`  [${section}] (${rowIds.length} row(s)):`);
    if (rowIds.length === 0) {
      console.log(`    (none)`);
    } else {
      for (const rowId of rowIds) {
        const name = repSection.getRowValue(rowId, 'name');
        const isActive = repSection.getRowValue(rowId, 'is_active');
        const effects: string[] = [];
        for (let i = 0; i < 3; i++) {
          const stat = repSection.getRowValue(rowId, `statistic${i}`);
          const val = repSection.getRowValue(rowId, `value${i}`);
          if (stat) {
            const num = Number(val);
            effects.push(`${stat}: ${num >= 0 ? '+' : ''}${val}`);
          }
        }
        const activeStr = isActive !== undefined ? ` (is_active: ${isActive})` : '';
        console.log(`    - Row ${rowId}: "${name}"${activeStr} -> [${effects.join(', ')}]`);
      }
    }
  }

  // Diagnostic
  console.log('\n--- Custom Modifier Status ---');
  const permSection = sheet.getRepeatingSection('repeating_permanentmodifiers');
  const hasMagPowerPermRow = permSection.getRowIds().some((rowId) => {
    for (let i = 0; i < 3; i++) {
      if (permSection.getRowValue(rowId, `statistic${i}`) === 'magical_power') {
        return true;
      }
    }
    return false;
  });
  if (magPermMod === 0 && hasMagPowerPermRow) {
    console.log(
      `  [!] Repeating permanent modifiers affecting magical_power are present in sheet rows, but magical_power_permanent_modifier is 0.`,
    );
    console.log(
      `      Cause: handleCustomModifiers() does not run on 'sheet:opened', and modifiers were added before event listeners attached.`,
    );
  } else {
    console.log(`  Custom modifiers are processed.`);
  }

  if (options.buildContext) {
    formatBuildDiagnostics(options.buildContext.diagnostics);
    formatParityDiffs(options.buildContext.spec, options.buildContext.parityDiffs);
    formatCompilerSummary(options.buildContext);
  }

  console.log('='.repeat(80) + '\n');
}

export function explainBuildFile(buildPath: string, options: { useCompiler?: boolean } = {}): void {
  const useCompiler = options.useCompiler ?? true;
  const entry = readBuildFile(buildPath, { throwOnError: false });

  if (!entry.spec) {
    console.error(`Failed to parse build file "${entry.filePath}":`);
    formatBuildDiagnostics(entry.diagnostics);
    process.exit(1);
  }

  withBuiltCreature(
    entry.spec,
    {
      useCompiler,
      actionMode: 'fallback',
      throwOnError: false,
      initialDiagnostics: entry.diagnostics,
    },
    ({ spec, creature, diagnostics, compiled }) => {
      const { parityDiffs, diagnostics: parityDiagnostics } = diffSheetSnapshot(
        creature,
        spec.sheetSnapshot,
      );
      explainCharacter(creature, {
        label: useCompiler ? 'Compiled Build Character' : 'Legacy Build Character',
        buildContext: {
          spec,
          diagnostics: [...diagnostics, ...parityDiagnostics],
          parityDiffs,
          compiled,
          useCompiler,
        },
      });
    },
  );
}

async function main() {
  cli
    .option('-b, --build <path>', 'Path to a character build JSON file (e.g. custom/sevrin.json)')
    .option('--no-compiler', 'Disable the rules compiler when loading a build file')
    .option('-c, --character <name>', 'Stock character name (e.g. "Sorcerer 4" or "Fighter 1")')
    .option('--class <string>', 'Filter stock character by class (e.g. "sorcerer")', 'sorcerer')
    .option('-l, --level <number>', 'Filter stock character by level (e.g. 4)', (val) =>
      parseInt(val, 10),
    )
    .parse(process.argv);

  if (cli.build) {
    explainBuildFile(cli.build, { useCompiler: Boolean(cli.compiler) });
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

  const creature = stock.getCharacter(targetName);
  if (!creature) {
    console.error(`Character "${targetName}" not found in stock characters.`);
    process.exit(1);
  }

  explainCharacter(creature, { label: 'Stock Character' });
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
