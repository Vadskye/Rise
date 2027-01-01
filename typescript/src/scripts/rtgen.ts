import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';

export interface LatexGenTask {
  type: string;
  /** Output path relative to typescript/ (uses forward slashes). */
  output: string;
}

export interface RtgenStep {
  label: string;
  cwd: 'typescript' | 'monster_ui';
  script: string;
  args?: string[];
}

export interface RtgenLogSummary {
  totalLines: number;
  validationWarnings: number;
  compilerFallbacks: number;
  strictlySuperiorWarnings: number;
  otherWarnings: number;
  errorLines: string[];
}

const TS_ROOT = path.resolve(__dirname, '../..');
const REPO_ROOT = path.resolve(TS_ROOT, '..');
const MONSTER_UI_ROOT = path.join(TS_ROOT, 'monster_ui');
const LOG_FILE = path.join(REPO_ROOT, 'rtgen.log');

export const LATEX_GEN_TASKS: readonly LatexGenTask[] = [
  { type: 'monster_descriptions', output: '../core_book/generated/monster_descriptions.tex' },
  { type: 'modules', output: '../core_book/generated/modules.tex' },
  {
    type: 'mystic_sphere_lists',
    output: '../comprehensive_codex/generated/mystic_sphere_lists.tex',
  },
  {
    type: 'mystic_sphere_spell_summaries',
    output: '../comprehensive_codex/generated/mystic_sphere_spell_summaries.tex',
  },
  {
    type: 'mystic_sphere_ritual_summaries',
    output: '../comprehensive_codex/generated/mystic_sphere_ritual_summaries.tex',
  },
  {
    type: 'mystic_sphere_descriptions',
    output: '../comprehensive_codex/generated/mystic_sphere_descriptions.tex',
  },
  {
    type: 'ritual_descriptions',
    output: '../comprehensive_codex/generated/ritual_descriptions.tex',
  },
  {
    type: 'archetype_descriptions',
    output: '../comprehensive_codex/generated/archetype_descriptions.tex',
  },
  { type: 'classes_chapter', output: '../comprehensive_codex/generated/classes.tex' },
  {
    type: 'combat_style_lists',
    output: '../comprehensive_codex/generated/combat_style_lists.tex',
  },
  {
    type: 'combat_style_summaries',
    output: '../comprehensive_codex/generated/combat_style_summaries.tex',
  },
  {
    type: 'combat_style_descriptions',
    output: '../comprehensive_codex/generated/combat_style_descriptions.tex',
  },
  // Equipment
  {
    type: 'equipment_magic_armor_descriptions',
    output: '../comprehensive_codex/generated/magic_armor.tex',
  },
  {
    type: 'equipment_magic_armor_tables',
    output: '../comprehensive_codex/generated/magic_armor_table.tex',
  },
  {
    type: 'equipment_magic_weapons_descriptions',
    output: '../comprehensive_codex/generated/magic_weapons.tex',
  },
  {
    type: 'equipment_magic_weapons_tables',
    output: '../comprehensive_codex/generated/magic_weapons_table.tex',
  },
  {
    type: 'equipment_implements_descriptions',
    output: '../comprehensive_codex/generated/implements.tex',
  },
  {
    type: 'equipment_implements_tables',
    output: '../comprehensive_codex/generated/implements_table.tex',
  },
  {
    type: 'equipment_apparel_descriptions',
    output: '../comprehensive_codex/generated/apparel.tex',
  },
  {
    type: 'equipment_apparel_tables',
    output: '../comprehensive_codex/generated/apparel_table.tex',
  },
  {
    type: 'equipment_consumable_tools_descriptions',
    output: '../comprehensive_codex/generated/consumable_tools.tex',
  },
  {
    type: 'equipment_consumable_tools_tables',
    output: '../comprehensive_codex/generated/consumable_tools_table.tex',
  },
  {
    type: 'equipment_permanent_tools_descriptions',
    output: '../comprehensive_codex/generated/permanent_tools.tex',
  },
  {
    type: 'equipment_permanent_tools_tables',
    output: '../comprehensive_codex/generated/permanent_tools_table.tex',
  },
  { type: 'equipment_relic_descriptions', output: '../core_book/generated/relics.tex' },
  { type: 'equipment_relic_tables', output: '../core_book/generated/relics_table.tex' },
  { type: 'equipment_everything_table', output: '../core_book/generated/everything_table.tex' },
];

export const GENERATED_DIRS: readonly string[] = [
  'core_book/generated',
  'comprehensive_codex/generated',
];

/**
 * Returns the ordered prerequisite steps that must succeed before generated/
 * directories are cleared and regenerated.
 */
export function buildStepPlan(): RtgenStep[] {
  return [
    { label: 'Extract lock files', cwd: 'typescript', script: 'extract:all' },
    { label: 'Generate monster TypeScript', cwd: 'monster_ui', script: 'monster_ts' },
    { label: 'Typecheck monster_ui (client + server)', cwd: 'monster_ui', script: 'typecheck' },
    { label: 'Build root TypeScript', cwd: 'typescript', script: 'build' },
    { label: 'Validate stamina', cwd: 'typescript', script: 'validate_stamina' },
  ];
}

/**
 * Summarizes verbose generation output written to rtgen.log into warning
 * category counts and hard error lines for concise console reporting.
 */
export function summarizeRtgenLog(output: string): RtgenLogSummary {
  const lines = output.split(/\r?\n/);
  let validationWarnings = 0;
  let compilerFallbacks = 0;
  let strictlySuperiorWarnings = 0;
  let otherWarnings = 0;
  const errorLines: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }

    if (/\bstrictly superior\b/i.test(line)) {
      strictlySuperiorWarnings++;
    } else if (/\bfallback\b/i.test(line) && /\bcompil|\bunparsed|\brule/i.test(line)) {
      compilerFallbacks++;
    } else if (/^validation\b.*\bwarn|\bwarning:.*validat/i.test(line)) {
      validationWarnings++;
    } else if (/\bwarn(?:ing)?\b/i.test(line)) {
      otherWarnings++;
    }

    if (/^(?:error|typeerror|referenceerror|syntaxerror):|\bERR!|\bFATAL\b/i.test(line)) {
      errorLines.push(line);
    }
  }

  return {
    totalLines: lines.length,
    validationWarnings,
    compilerFallbacks,
    strictlySuperiorWarnings,
    otherWarnings,
    errorLines,
  };
}

function runNpmScript(
  cwd: string,
  script: string,
  extraArgs: string[] = [],
  options: { capture?: boolean } = {},
): { status: number; stdout: string; stderr: string } {
  const npmArgs = ['run', script, ...(extraArgs.length > 0 ? ['--', ...extraArgs] : [])];
  const npmExecPath = process.env.npm_execpath;

  const command = npmExecPath ? process.execPath : process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const args = npmExecPath ? [npmExecPath, ...npmArgs] : npmArgs;

  const result = spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    stdio: options.capture ? 'pipe' : 'inherit',
    shell: !npmExecPath && process.platform === 'win32',
  });

  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

function resetGeneratedDirs(): void {
  for (const relDir of GENERATED_DIRS) {
    const absDir = path.join(REPO_ROOT, relDir);
    fs.rmSync(absDir, { recursive: true, force: true });
    fs.mkdirSync(absDir, { recursive: true });
  }
}

function main(): void {
  const steps = buildStepPlan();
  for (const step of steps) {
    console.log(`[rtgen] ${step.label}...`);
    const cwd = step.cwd === 'monster_ui' ? MONSTER_UI_ROOT : TS_ROOT;
    const res = runNpmScript(cwd, step.script, step.args ?? []);
    if (res.status !== 0) {
      console.error(`[rtgen] FAILED: ${step.label} (exit code ${res.status})`);
      process.exit(res.status);
    }
  }

  // Only clear generated/ after all prerequisite checks succeed so a failure
  // in extract/monster_ui/build/validate_stamina never leaves generated/ empty.
  console.log('[rtgen] Cleaning generated/ directories...');
  resetGeneratedDirs();

  if (fs.existsSync(LOG_FILE)) {
    fs.rmSync(LOG_FILE, { force: true });
  }

  const logChunks: string[] = [];
  console.log(
    `[rtgen] Generating ${LATEX_GEN_TASKS.length} LaTeX targets (logging to rtgen.log)...`,
  );
  for (const task of LATEX_GEN_TASKS) {
    const res = runNpmScript(TS_ROOT, 'generate_latex', ['-t', task.type, '-o', task.output], {
      capture: true,
    });
    const combined = `${res.stdout}${res.stderr}`;
    logChunks.push(combined);
    fs.appendFileSync(LOG_FILE, combined, 'utf8');

    if (res.status !== 0) {
      console.error(`[rtgen] FAILED: generate_latex -t ${task.type} (exit code ${res.status})`);
      const stderrTail = combined.trim().split(/\r?\n/).slice(-20).join('\n');
      if (stderrTail) {
        console.error(stderrTail);
      }
      process.exit(res.status);
    }
  }

  console.log('[rtgen] Generating uncommon species classes...');
  const uncommonRes = runNpmScript(TS_ROOT, 'generate_uncommon_species_classes', [], {
    capture: true,
  });
  const uncommonCombined = `${uncommonRes.stdout}${uncommonRes.stderr}`;
  logChunks.push(uncommonCombined);
  fs.appendFileSync(LOG_FILE, uncommonCombined, 'utf8');

  if (uncommonRes.status !== 0) {
    console.error(
      `[rtgen] FAILED: generate_uncommon_species_classes (exit code ${uncommonRes.status})`,
    );
    const stderrTail = uncommonCombined.trim().split(/\r?\n/).slice(-20).join('\n');
    if (stderrTail) {
      console.error(stderrTail);
    }
    process.exit(uncommonRes.status);
  }

  const summary = summarizeRtgenLog(logChunks.join('\n'));
  const totalWarnings =
    summary.validationWarnings +
    summary.compilerFallbacks +
    summary.strictlySuperiorWarnings +
    summary.otherWarnings;

  console.log(
    `[rtgen] Done. ${LATEX_GEN_TASKS.length + 1} generation task(s) succeeded. ` +
      `Warnings: ${totalWarnings} ` +
      `(validation: ${summary.validationWarnings}, ` +
      `compiler fallbacks: ${summary.compilerFallbacks}, ` +
      `strictly superior: ${summary.strictlySuperiorWarnings}, ` +
      `other: ${summary.otherWarnings}). ` +
      `Full log: rtgen.log`,
  );

  if (summary.errorLines.length > 0) {
    console.error(`[rtgen] Error lines detected in rtgen.log (${summary.errorLines.length}):`);
    for (const line of summary.errorLines.slice(0, 20)) {
      console.error(`  ${line}`);
    }
  }
}

const invokedBase =
  typeof process !== 'undefined' && process.argv[1] ? path.basename(process.argv[1]) : '';
if (require.main === module || invokedBase === 'rtgen.ts' || invokedBase === 'rtgen.js') {
  main();
}
