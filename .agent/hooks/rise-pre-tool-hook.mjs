#!/usr/bin/env node
/**
 * Rise-specific PreToolUse hook.
 *
 * Enforces two deterministic repository guardrails:
 * 1. Denies direct edit_file / write_file calls against generated outputs.
 * 2. Denies unbounded read_file calls (>500 lines or missing StartLine/EndLine)
 *    on *.log files and oversized character-sheet monoliths.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_BOUNDED_READ_LINES = 500;

const GENERATED_DIR_RULES = [
  {
    prefix: 'core_book/generated/',
    reason:
      'core_book/generated/ is generated output. Edit the source under typescript/src/ or rust/src/ and regenerate (e.g. bin/rtgen.ps1 or bin/rgen).',
  },
  {
    prefix: 'comprehensive_codex/generated/',
    reason:
      'comprehensive_codex/generated/ is generated output. Edit the source under typescript/src/ or rust/src/ and regenerate (e.g. bin/rtgen.ps1).',
  },
  {
    prefix: 'typescript/src/generated/',
    reason:
      'typescript/src/generated/ is generated output. Edit the upstream LaTeX/source file and re-run its extractor script.',
  },
];

const GENERATED_FILE_RULES = [
  {
    suffix: 'typescript/src/monsters/individual_monsters/monsters_from_ui.ts',
    reason:
      'monsters_from_ui.ts is generated from typescript/monster_ui/monsters_from_ui.json. Edit the JSON or use Monster Creator UI, then run `npm run monster_ts` in typescript/monster_ui/.',
  },
];

const BOUNDED_READ_EXACT_SUFFIXES = [
  'typescript/src/character_sheet/creature.ts',
  'typescript/src/character_sheet/sheet_worker.ts',
];

function normalizePath(rawPath) {
  return String(rawPath).replace(/\\/g, '/').replace(/\/+/g, '/');
}

function getRepoRelativePath(rawPath) {
  const normalized = normalizePath(rawPath);
  const lower = normalized.toLowerCase();
  const marker = '/rise/';
  const idx = lower.lastIndexOf(marker);
  if (idx !== -1) {
    return normalized.slice(idx + marker.length);
  }
  return normalized.replace(/^\.\//, '');
}

export function evaluateRisePreToolUse(payload) {
  const toolName = String(payload?.toolCall?.name ?? '').toLowerCase();
  const args = payload?.toolCall?.args ?? {};
  const rawPath = args.Path ?? args.path;

  if (typeof rawPath !== 'string' || !rawPath.trim()) {
    return { decision: 'allow' };
  }

  const relPath = getRepoRelativePath(rawPath);
  const relLower = relPath.toLowerCase();

  if (toolName === 'edit_file' || toolName === 'write_file') {
    for (const rule of GENERATED_DIR_RULES) {
      if (relLower.startsWith(rule.prefix)) {
        return { decision: 'deny', reason: rule.reason };
      }
    }
    for (const rule of GENERATED_FILE_RULES) {
      if (relLower === rule.suffix) {
        return { decision: 'deny', reason: rule.reason };
      }
    }
    return { decision: 'allow' };
  }

  if (toolName === 'read_file') {
    const isLog = relLower.endsWith('.log');
    const isMonolith = BOUNDED_READ_EXACT_SUFFIXES.some((s) => relLower === s);
    if (!isLog && !isMonolith) {
      return { decision: 'allow' };
    }

    const startLine = Number(args.StartLine ?? args.startLine);
    const endLine = Number(args.EndLine ?? args.endLine);
    const hasBounds =
      Number.isInteger(startLine) &&
      Number.isInteger(endLine) &&
      startLine >= 1 &&
      endLine >= startLine;

    if (!hasBounds) {
      return {
        decision: 'deny',
        reason: `Unbounded read_file blocked on ${relPath}. Use rg -n to locate relevant lines (or npm run parse_latex_log for *.log) and pass StartLine/EndLine with a range <= ${MAX_BOUNDED_READ_LINES} lines.`,
      };
    }

    const span = endLine - startLine + 1;
    if (span > MAX_BOUNDED_READ_LINES) {
      return {
        decision: 'deny',
        reason: `Read range (${span} lines) exceeds ${MAX_BOUNDED_READ_LINES}-line limit on ${relPath}. Narrow StartLine/EndLine after using rg -n.`,
      };
    }
  }

  return { decision: 'allow' };
}

async function readStdin() {
  return new Promise((resolve, reject) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => {
      data += chunk;
    });
    process.stdin.on('end', () => resolve(data));
    process.stdin.on('error', reject);
  });
}

async function main() {
  try {
    const input = (await readStdin()).trim();
    if (!input) {
      process.stdout.write(JSON.stringify({ decision: 'allow' }) + '\n');
      return;
    }
    const payload = JSON.parse(input);
    const result = evaluateRisePreToolUse(payload);
    process.stdout.write(JSON.stringify(result) + '\n');
  } catch (err) {
    process.stdout.write(
      JSON.stringify({
        decision: 'allow',
        reason: `rise-pre-tool-hook failed open on parse error: ${err instanceof Error ? err.message : String(err)}`,
      }) + '\n',
    );
  }
}

const isCliEntrypoint =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isCliEntrypoint) {
  main();
}
