#!/usr/bin/env node
/**
 * Rise-specific PreToolUse hook.
 *
 * Enforces three deterministic repository guardrails:
 * 1. Denies direct edit_file / write_file calls against generated outputs.
 * 2. Denies unbounded read_file calls (>500 lines or missing StartLine/EndLine)
 *    on *.log files and oversized character-sheet monoliths.
 * 3. Denies bare npm/npx (vitest/tsc/prettier) run_command calls from the Rise
 *    root when no cwd switch into typescript/ or --prefix flag is present.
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

const TYPESCRIPT_NPX_TOOLS = new Set(['vitest', 'tsc', 'prettier']);
const CD_COMMANDS = new Set(['cd', 'set-location', 'sl', 'push-location', 'pushd']);
const NPX_VALUE_FLAGS = new Set(['-p', '--package', '-c', '--call']);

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

function splitCommandSegments(commandLine) {
  const segments = [];
  let current = '';
  let quote = null;

  for (let i = 0; i < commandLine.length; i++) {
    const ch = commandLine[i];
    if (quote === "'") {
      current += ch;
      if (ch === "'") {
        quote = null;
      }
      continue;
    }
    if (quote === '"') {
      current += ch;
      if (ch === '"') {
        quote = null;
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      current += ch;
      continue;
    }
    if (commandLine.startsWith('&&', i) || commandLine.startsWith('||', i)) {
      segments.push(current);
      current = '';
      i++;
      continue;
    }
    if (ch === ';') {
      segments.push(current);
      current = '';
      continue;
    }
    current += ch;
  }

  segments.push(current);
  return segments;
}

function tokenizeSimple(segment) {
  const tokens = [];
  let current = '';
  let quote = null;

  for (let i = 0; i < segment.length; i++) {
    const ch = segment[i];
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (current) {
        tokens.push(current);
        current = '';
      }
      continue;
    }
    current += ch;
  }

  if (current) {
    tokens.push(current);
  }
  return tokens;
}

function classifyCwd(rawCwd) {
  const normalized = normalizePath(rawCwd).replace(/\/$/, '').toLowerCase();
  if (/\/rise\/typescript(?:\/|$)/.test(normalized)) {
    return 'typescript';
  }
  if (normalized.endsWith('/rise') || normalized.includes('/rise/')) {
    return 'rise-root';
  }
  return 'other';
}

function hasPrefixFlag(tokens) {
  return tokens.some((tok) => tok === '--prefix' || tok.startsWith('--prefix='));
}

function getNpxTool(tokens) {
  for (let i = 1; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok === '--') {
      return tokens[i + 1]?.toLowerCase() ?? null;
    }
    if (tok.startsWith('-')) {
      if (NPX_VALUE_FLAGS.has(tok) || tok === '--prefix') {
        i++;
      }
      continue;
    }
    return tok.toLowerCase();
  }
  return null;
}

function evaluateRiseCommandCwd(payload) {
  const args = payload?.toolCall?.args ?? {};
  const commandLine = args.CommandLine ?? args.commandLine ?? args.command ?? args.cmd;
  if (typeof commandLine !== 'string' || !commandLine.trim()) {
    return { decision: 'allow' };
  }

  const rawCwd = payload?.cwd ?? payload?.workingDirectory ?? args.Cwd ?? args.cwd;
  let cwdState = typeof rawCwd === 'string' && rawCwd.trim() ? classifyCwd(rawCwd) : 'rise-root';

  for (const rawSegment of splitCommandSegments(commandLine)) {
    const tokens = tokenizeSimple(rawSegment.trim());
    if (tokens.length === 0) {
      continue;
    }

    const head = tokens[0].toLowerCase();
    if (CD_COMMANDS.has(head)) {
      let target = tokens[1];
      if (target && (target.toLowerCase() === '-path' || target.toLowerCase() === '-literalpath')) {
        target = tokens[2];
      }
      if (!target) {
        continue;
      }
      const normTarget = normalizePath(target).replace(/\/$/, '');
      const lowerTarget = normTarget.toLowerCase();
      if (/(?:^|\/)typescript(?:\/|$)/.test(lowerTarget)) {
        cwdState = 'typescript';
      } else if (cwdState === 'typescript' && !lowerTarget.startsWith('..') && !/^[a-z]:\//.test(lowerTarget) && !lowerTarget.startsWith('/')) {
        // Relative cd inside typescript/ (e.g., monster_ui) stays inside typescript/.
        cwdState = 'typescript';
      } else if (lowerTarget === '..' || lowerTarget.endsWith('/rise')) {
        cwdState = 'rise-root';
      } else if (/^[a-z]:\//.test(lowerTarget) || lowerTarget.startsWith('/')) {
        cwdState = classifyCwd(normTarget);
      } else {
        cwdState = 'rise-root';
      }
      continue;
    }

    if (cwdState !== 'rise-root' || hasPrefixFlag(tokens)) {
      continue;
    }

    if (head === 'npm' || head === 'npm.cmd') {
      return {
        decision: 'deny',
        reason:
          'Run npm.cmd from Rise/typescript/ (e.g., Set-Location typescript; npm.cmd ...) or pass --prefix typescript.',
      };
    }

    if (head === 'npx' || head === 'npx.cmd') {
      const tool = getNpxTool(tokens);
      if (tool && TYPESCRIPT_NPX_TOOLS.has(tool)) {
        return {
          decision: 'deny',
          reason: `Run npx.cmd ${tool} from Rise/typescript/ (e.g., Set-Location typescript; npx.cmd ${tool} ...) or pass --prefix typescript.`,
        };
      }
    }
  }

  return { decision: 'allow' };
}

export function evaluateRisePreToolUse(payload) {
  const toolName = String(payload?.toolCall?.name ?? '').toLowerCase();
  if (toolName === 'run_command') {
    return evaluateRiseCommandCwd(payload);
  }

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
