/**
 * Diagnostic CLI for validating clause pattern modules without crashing on module load.
 *
 * Scans `src/compiler/parser/patterns/*.ts` (excluding `*.test.ts`), dynamically loads each
 * module in its own `try/catch`, collects exported `*_PATTERNS` arrays, and runs
 * `collectPatternRegistryIssues` with per-file and priority attribution.
 */

import * as fs from 'fs';
import { pathToFileURL } from 'node:url';
import * as path from 'path';
import {
  collectPatternRegistryIssues,
  type PatternDef,
  type PatternValidationIssueKind,
} from '@src/compiler/pattern_dsl';

export interface LoadedPatternGroup {
  readonly file: string;
  readonly patterns: readonly PatternDef<unknown>[];
}

export interface PatternLoadError {
  readonly file: string;
  readonly message: string;
}

export interface AttributedPatternRef {
  readonly id: string;
  readonly file: string;
  readonly priorityGroup?: string;
  readonly priority?: number;
}

export interface AttributedPatternIssue {
  readonly kind: PatternValidationIssueKind;
  readonly message: string;
  readonly patterns: readonly AttributedPatternRef[];
}

export interface PatternCheckResult {
  readonly ok: boolean;
  readonly moduleCount: number;
  readonly patternCount: number;
  readonly loadErrors: readonly PatternLoadError[];
  readonly issues: readonly AttributedPatternIssue[];
}

const DEFAULT_PATTERNS_DIR = path.resolve(__dirname, '..', 'compiler', 'parser', 'patterns');
const PATTERNS_EXPORT_RE = /_PATTERNS$/;
const PRIORITY_HINT =
  'Add matching priorityGroup and distinct priority values, or tighten literal prefix';

/**
 * Runs `collectPatternRegistryIssues` across already-loaded pattern groups and attaches
 * `file`, `priorityGroup`, and `priority` attribution to each involved pattern ID.
 */
export function checkLoadedPatternGroups(
  groups: readonly LoadedPatternGroup[],
  loadErrors: readonly PatternLoadError[] = [],
): PatternCheckResult {
  const allDefs: PatternDef<unknown>[] = [];
  const metaById = new Map<string, AttributedPatternRef[]>();

  for (const group of groups) {
    for (const def of group.patterns) {
      allDefs.push(def);
      const ref: AttributedPatternRef = {
        id: def.id,
        file: group.file,
        ...(def.priorityGroup !== undefined ? { priorityGroup: def.priorityGroup } : {}),
        ...(def.priority !== undefined ? { priority: def.priority } : {}),
      };
      const existing = metaById.get(def.id);
      if (existing) {
        existing.push(ref);
      } else {
        metaById.set(def.id, [ref]);
      }
    }
  }

  const rawIssues = collectPatternRegistryIssues(allDefs);
  const issues: AttributedPatternIssue[] = rawIssues.map((issue) => {
    const patterns: AttributedPatternRef[] = [];
    for (const patternId of issue.patternIds) {
      const refs = metaById.get(patternId);
      if (!refs || refs.length === 0) {
        continue;
      }
      if (issue.kind === 'duplicate_id') {
        patterns.push(...refs);
      } else {
        patterns.push(refs[0]);
      }
    }
    return {
      kind: issue.kind,
      message: issue.message,
      patterns,
    };
  });

  return {
    ok: loadErrors.length === 0 && issues.length === 0,
    moduleCount: groups.length,
    patternCount: allDefs.length,
    loadErrors,
    issues,
  };
}

/**
 * Dynamically imports every non-test `*.ts` file in `patternsDir`, capturing load errors per file
 * and collecting exported `*_PATTERNS` arrays. Files exporting zero `*_PATTERNS` arrays are skipped.
 */
export async function loadPatternGroupsFromDir(patternsDir: string): Promise<{
  readonly groups: readonly LoadedPatternGroup[];
  readonly loadErrors: readonly PatternLoadError[];
}> {
  const entries = fs.readdirSync(patternsDir, { withFileTypes: true });
  const files = entries
    .filter(
      (entry) =>
        entry.isFile() &&
        entry.name.endsWith('.ts') &&
        !entry.name.endsWith('.test.ts') &&
        !entry.name.endsWith('.d.ts'),
    )
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));

  const groups: LoadedPatternGroup[] = [];
  const loadErrors: PatternLoadError[] = [];

  for (const file of files) {
    const fullPath = path.join(patternsDir, file);
    let mod: Record<string, unknown>;
    try {
      mod = (await import(pathToFileURL(fullPath).toString())) as Record<string, unknown>;
    } catch (err) {
      loadErrors.push({
        file,
        message: err instanceof Error ? err.message : String(err),
      });
      continue;
    }

    const patterns: PatternDef<unknown>[] = [];
    let hasPatternsExport = false;
    for (const [exportName, value] of Object.entries(mod)) {
      if (PATTERNS_EXPORT_RE.test(exportName) && Array.isArray(value)) {
        hasPatternsExport = true;
        patterns.push(...(value as readonly PatternDef<unknown>[]));
      }
    }

    if (hasPatternsExport) {
      groups.push({ file, patterns });
    }
  }

  return { groups, loadErrors };
}

function formatCheckResult(result: PatternCheckResult): string {
  if (result.ok) {
    return `OK: ${result.moduleCount} pattern modules, ${result.patternCount} patterns, 0 issues.`;
  }

  const lines: string[] = [
    `FAILED: ${result.moduleCount} pattern modules, ${result.patternCount} patterns, ${result.loadErrors.length} load error(s), ${result.issues.length} issue(s).`,
  ];

  for (const err of result.loadErrors) {
    lines.push(`\n[load_error] ${err.file}: ${err.message}`);
  }

  for (const issue of result.issues) {
    lines.push(`\n[${issue.kind}] ${issue.message}`);
    for (const ref of issue.patterns) {
      const group = ref.priorityGroup ?? 'none';
      const priority = ref.priority ?? 0;
      lines.push(
        `  - ${ref.id} (file: ${ref.file}, priorityGroup: ${group}, priority: ${priority})`,
      );
    }
    lines.push(`  Hint: ${PRIORITY_HINT}.`);
  }

  return lines.join('\n');
}

async function main(): Promise<void> {
  const jsonFlag = process.argv.slice(2).includes('--json');
  const { groups, loadErrors } = await loadPatternGroupsFromDir(DEFAULT_PATTERNS_DIR);
  const result = checkLoadedPatternGroups(groups, loadErrors);

  if (jsonFlag) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(formatCheckResult(result));
  }

  process.exit(result.ok ? 0 : 1);
}

const invokedBase =
  typeof process !== 'undefined' && process.argv[1] ? path.basename(process.argv[1]) : '';
if (
  require.main === module ||
  invokedBase === 'check_patterns.ts' ||
  invokedBase === 'check_patterns.js'
) {
  main().catch((err) => {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`Error: ${message}`);
    process.exit(1);
  });
}
