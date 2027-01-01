import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { checkArmorLock } from './extract_armor';
import { checkFeatsLock } from './extract_feats';
import { checkMaterialsLock } from './extract_materials';
import { checkWeaponsLock } from './extract_weapons';

export type GateName =
  | 'eol'
  | 'armor-lock'
  | 'feats-lock'
  | 'materials-lock'
  | 'weapons-lock'
  | 'typecheck'
  | 'monster-ui-typecheck'
  | 'lint'
  | 'prettier-check'
  | 'test'
  | 'validate:stamina'
  | 'validate:monsters'
  | 'lint:latex'
  | 'negative-grep';

export const ALL_GATES: readonly GateName[] = [
  'eol',
  'armor-lock',
  'feats-lock',
  'materials-lock',
  'weapons-lock',
  'typecheck',
  'monster-ui-typecheck',
  'lint',
  'prettier-check',
  'test',
  'validate:stamina',
  'validate:monsters',
  'lint:latex',
];

export const DEFAULT_GATES: readonly GateName[] = [
  'eol',
  'armor-lock',
  'feats-lock',
  'materials-lock',
  'weapons-lock',
  'typecheck',
  'monster-ui-typecheck',
  'lint',
  'prettier-check',
  'test',
  'validate:stamina',
  'validate:monsters',
  'lint:latex',
];

export interface NegativeGrepSpec {
  targetPath: string;
  pattern: string;
}

export interface VerifyArgs {
  gates: GateName[];
  testPaths: string[];
  negativeGreps: NegativeGrepSpec[];
  changed: boolean;
  showWarnings: boolean;
  maxErrors: number;
  json: boolean;
  help: boolean;
}

export interface GateResult {
  name: GateName;
  ok: boolean;
  durationMs: number;
  summary: string;
  warningCount: number;
  errors: string[];
}

export interface EslintMessage {
  ruleId?: string | null;
  severity: number;
  message: string;
  line?: number;
  column?: number;
}

export interface EslintFileResult {
  filePath: string;
  messages: EslintMessage[];
  errorCount: number;
  warningCount: number;
}

export interface EslintSummaryResult {
  errorCount: number;
  warningCount: number;
  summary: string;
  errors: string[];
  warnings: string[];
}

export interface TscErrorGroupSummary {
  totalErrors: number;
  lines: string[];
}

export interface VitestAssertionResult {
  fullName?: string;
  title?: string;
  status?: string;
  failureMessages?: string[];
}

export interface VitestSuiteResult {
  name?: string;
  status?: string;
  message?: string;
  assertionResults?: VitestAssertionResult[];
}

export interface VitestJsonReport {
  numTotalTestSuites?: number;
  numPassedTestSuites?: number;
  numFailedTestSuites?: number;
  numPendingTestSuites?: number;
  numTotalTests?: number;
  numPassedTests?: number;
  numFailedTests?: number;
  numPendingTests?: number;
  numTodoTests?: number;
  success?: boolean;
  testResults?: VitestSuiteResult[];
}

export interface VitestSummaryOptions {
  maxFiles: number;
  maxTestsPerFile: number;
  showMessage: boolean;
  baseDir?: string;
}

export interface VitestSummaryResult {
  header: string;
  lines: string[];
  failedSuites: number;
  failedTests: number;
  ok: boolean;
}

interface CommandOutput {
  code: number;
  stdout: string;
  stderr: string;
  durationMs: number;
}

function canonicalizeDir(dirPath: string): string {
  try {
    return fs.realpathSync.native(dirPath);
  } catch {
    return path.resolve(dirPath);
  }
}

const TS_ROOT = canonicalizeDir(path.resolve(__dirname, '../..'));
const REPO_ROOT = canonicalizeDir(path.resolve(TS_ROOT, '..'));

const EOL_TEXT_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.json',
  '.md',
  '.less',
  '.css',
  '.html',
  '.yml',
  '.yaml',
  '.ps1',
]);

const EOL_EXCLUDE_DIRS = new Set(['node_modules', 'dist', '.git', 'latex.out', 'monster_ui']);

const NEGATIVE_GREP_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.mjs',
  '.cjs',
  '.json',
  '.tex',
  '.md',
  '.rs',
  '.py',
  '.less',
  '.css',
  '.ps1',
]);

const NEGATIVE_GREP_SKIP_DIRS = new Set(['node_modules', 'dist', '.git', 'latex.out']);

const TSC_ERROR_REGEX = /^(.+?)\((\d+),(\d+)\):\s+error\s+(TS\d+):\s*(.+)$/;
const TSC_GLOBAL_ERROR_REGEX = /^error\s+(TS\d+):\s*(.+)$/;
const DIAGNOSTIC_START_REGEX = /^[^\s].*\(\d+,\d+\): (?:error|warning) TS\d+:/;
const ANSI_ESCAPE_REGEX = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');

function isGateName(value: string): value is GateName {
  return (ALL_GATES as readonly string[]).includes(value);
}

function parseNonNegativeInt(raw: string | undefined, flag: string): number {
  if (raw === undefined || !/^\d+$/.test(raw)) {
    throw new Error(`Flag --${flag} must be a non-negative integer (got: ${String(raw)}).`);
  }
  return Number.parseInt(raw, 10);
}

export function formatUsage(): string {
  return [
    'Usage: tsx src/scripts/verify.ts [options]',
    '',
    'Options:',
    `  --gates <list>              Comma-separated gates (${ALL_GATES.join(', ')})`,
    '  --test-path <path>          Run specific Vitest file/dir (repeatable; implies test gate)',
    '  --negative-grep <p>=<re>    Fail if regex matches under path (repeatable)',
    '  --changed                   Run typecheck + matching co-located tests for git changes',
    '  --show-warnings             Include ESLint warnings and passing gate details',
    '  --max-errors <n>            Cap reported error lines per gate (default: 15)',
    '  --json                      Emit machine-readable JSON output',
    '  -h, --help                  Show this help message',
    '',
    `Default gates: ${DEFAULT_GATES.join(', ')}`,
    'Opt-in gates:  negative-grep (via --negative-grep)',
  ].join('\n');
}

export function parseVerifyArgs(argv: string[]): VerifyArgs {
  let explicitGates: GateName[] | undefined;
  const testPaths: string[] = [];
  const negativeGreps: NegativeGrepSpec[] = [];
  let changed = false;
  let showWarnings = false;
  let maxErrors = 15;
  let json = false;
  let help = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case '--gates': {
        const raw = argv[++i];
        if (!raw) {
          throw new Error('Flag --gates requires a comma-separated list of gate names.');
        }
        const parsed: GateName[] = [];
        for (const item of raw.split(',')) {
          const trimmed = item.trim();
          if (!trimmed) {
            continue;
          }
          if (!isGateName(trimmed)) {
            throw new Error(`Unknown gate "${trimmed}". Valid gates: ${ALL_GATES.join(', ')}.`);
          }
          if (!parsed.includes(trimmed)) {
            parsed.push(trimmed);
          }
        }
        if (parsed.length === 0) {
          throw new Error('Flag --gates must specify at least one valid gate.');
        }
        explicitGates = parsed;
        break;
      }
      case '--test-path': {
        const raw = argv[++i];
        if (!raw) {
          throw new Error('Flag --test-path requires a file or directory path.');
        }
        testPaths.push(raw);
        break;
      }
      case '--negative-grep': {
        const raw = argv[++i];
        if (!raw) {
          throw new Error('Flag --negative-grep requires <path>=<regex>.');
        }
        const eqIdx = raw.indexOf('=');
        if (eqIdx <= 0 || eqIdx === raw.length - 1) {
          throw new Error(`Invalid --negative-grep spec "${raw}". Expected <path>=<regex>.`);
        }
        const targetPath = raw.slice(0, eqIdx);
        const pattern = raw.slice(eqIdx + 1);
        try {
          new RegExp(pattern);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          throw new Error(`Invalid regex in --negative-grep "${raw}": ${msg}`);
        }
        negativeGreps.push({ targetPath, pattern });
        break;
      }
      case '--changed':
        changed = true;
        break;
      case '--show-warnings':
        showWarnings = true;
        break;
      case '--max-errors':
        maxErrors = parseNonNegativeInt(argv[++i], 'max-errors');
        break;
      case '--json':
        json = true;
        break;
      case '--help':
      case '-h':
        help = true;
        break;
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }

  let gates: GateName[];
  if (explicitGates) {
    gates = [...explicitGates];
  } else if (testPaths.length > 0 || negativeGreps.length > 0) {
    gates = [];
  } else if (changed) {
    gates = ['typecheck'];
  } else {
    gates = [...DEFAULT_GATES];
  }

  if (testPaths.length > 0 && !gates.includes('test')) {
    gates.push('test');
  }
  if (negativeGreps.length > 0 && !gates.includes('negative-grep')) {
    gates.push('negative-grep');
  }

  return {
    gates,
    testPaths,
    negativeGreps,
    changed,
    showWarnings,
    maxErrors,
    json,
    help,
  };
}

function normalizeDisplayPath(filePath: string, baseDir: string): string {
  const rel = path.relative(baseDir, filePath).replace(/\\/g, '/');
  return rel.startsWith('..') ? filePath.replace(/\\/g, '/') : rel;
}

function splitTypecheckBlocks(output: string): string[] {
  const blocks: string[] = [];
  let current: string[] = [];

  for (const line of output.split(/\r?\n/)) {
    if (DIAGNOSTIC_START_REGEX.test(line)) {
      if (current.length > 0) {
        blocks.push(current.join('\n'));
      }
      current = [line];
    } else if (current.length > 0) {
      current.push(line);
    } else if (line.trim()) {
      blocks.push(line);
    }
  }
  if (current.length > 0) {
    blocks.push(current.join('\n'));
  }
  return blocks;
}

export function dedupeTypecheckOutput(baseOutput: string, testOutput: string): string {
  const seen = new Set(splitTypecheckBlocks(baseOutput).map((block) => block.trim()));
  const unique = splitTypecheckBlocks(testOutput).filter((block) => !seen.has(block.trim()));
  return unique.join('\n');
}

export function groupTscErrors(output: string, maxErrors: number): TscErrorGroupSummary {
  const groups = new Map<string, { count: number; firstLine: string }>();
  const globalErrors: string[] = [];
  let totalErrors = 0;

  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }

    const match = TSC_ERROR_REGEX.exec(line);
    if (match) {
      const file = match[1].replace(/\\/g, '/');
      const message = `${match[4]}: ${match[5]} (line ${match[2]})`;
      totalErrors++;
      const existing = groups.get(file);
      if (existing) {
        existing.count++;
      } else {
        groups.set(file, { count: 1, firstLine: message });
      }
      continue;
    }

    const globalMatch = TSC_GLOBAL_ERROR_REGEX.exec(line);
    if (globalMatch) {
      totalErrors++;
      globalErrors.push(`${globalMatch[1]}: ${globalMatch[2]}`);
    }
  }

  const allLines: string[] = [];
  for (const [file, info] of groups.entries()) {
    const label = info.count === 1 ? 'error' : 'errors';
    allLines.push(`${file}: ${info.count} ${label} — ${info.firstLine}`);
  }
  for (const g of globalErrors) {
    allLines.push(g);
  }

  if (allLines.length === 0 && output.trim()) {
    const fallback = output
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    const capped = fallback.slice(0, maxErrors);
    if (fallback.length > maxErrors) {
      capped.push(`... and ${fallback.length - maxErrors} more lines`);
    }
    return { totalErrors: 0, lines: capped };
  }

  const lines = allLines.slice(0, maxErrors);
  if (allLines.length > maxErrors) {
    lines.push(`... and ${allLines.length - maxErrors} more error group(s)`);
  }

  return { totalErrors, lines };
}

export function summarizeEslintJson(
  results: EslintFileResult[],
  opts: { maxErrors: number; showWarnings: boolean; baseDir?: string },
): EslintSummaryResult {
  const baseDir = opts.baseDir ?? process.cwd();
  let errorCount = 0;
  let warningCount = 0;
  const allErrors: string[] = [];
  const allWarnings: string[] = [];

  for (const file of results) {
    const displayPath = normalizeDisplayPath(file.filePath, baseDir);
    const messages = Array.isArray(file.messages) ? file.messages : [];
    for (const msg of messages) {
      const loc = msg.line ? `:${msg.line}${msg.column ? `:${msg.column}` : ''}` : '';
      const rule = msg.ruleId ? ` (${msg.ruleId})` : '';
      const formatted = `${displayPath}${loc}: ${msg.message}${rule}`;
      if (msg.severity === 2) {
        errorCount++;
        allErrors.push(formatted);
      } else if (msg.severity === 1) {
        warningCount++;
        if (opts.showWarnings) {
          allWarnings.push(`[warn] ${formatted}`);
        }
      }
    }
  }

  const cappedErrors = allErrors.slice(0, opts.maxErrors);
  if (allErrors.length > opts.maxErrors) {
    cappedErrors.push(`... and ${allErrors.length - opts.maxErrors} more error(s)`);
  }

  const cappedWarnings = opts.showWarnings ? allWarnings.slice(0, opts.maxErrors) : [];
  if (opts.showWarnings && allWarnings.length > opts.maxErrors) {
    cappedWarnings.push(`... and ${allWarnings.length - opts.maxErrors} more warning(s)`);
  }

  const errWord = errorCount === 1 ? 'error' : 'errors';
  const warnWord = warningCount === 1 ? 'warning' : 'warnings';
  const summary = `${errorCount} ${errWord}, ${warningCount} ${warnWord}`;

  return {
    errorCount,
    warningCount,
    summary,
    errors: cappedErrors,
    warnings: cappedWarnings,
  };
}

function firstCleanLine(text: string | undefined, maxLen = 160): string {
  if (!text) {
    return '';
  }
  const stripped = text.replace(ANSI_ESCAPE_REGEX, '');
  const first =
    stripped
      .split(/\r?\n/)
      .find((line) => line.trim().length > 0)
      ?.trim() ?? '';
  return first.length > maxLen ? `${first.slice(0, maxLen - 3)}...` : first;
}

export function summarizeVitestJson(
  report: VitestJsonReport,
  opts: VitestSummaryOptions,
): VitestSummaryResult {
  const baseDir = opts.baseDir ?? process.cwd();
  const passedSuites = report.numPassedTestSuites ?? 0;
  const failedSuites = report.numFailedTestSuites ?? 0;
  const totalSuites = report.numTotalTestSuites ?? 0;
  const passedTests = report.numPassedTests ?? 0;
  const failedTests = report.numFailedTests ?? 0;
  const skippedPending = (report.numPendingTests ?? 0) + (report.numTodoTests ?? 0);
  const totalTests = report.numTotalTests ?? 0;

  const header = `Suites: ${passedSuites} passed, ${failedSuites} failed, ${totalSuites} total | Tests: ${passedTests} passed, ${failedTests} failed, ${skippedPending} skipped/pending, ${totalTests} total`;
  const lines: string[] = [];

  const testResults = Array.isArray(report.testResults) ? report.testResults : [];
  const failingSuites = testResults.filter((suite) => {
    if (suite.status === 'failed') {
      return true;
    }
    const assertions = Array.isArray(suite.assertionResults) ? suite.assertionResults : [];
    return assertions.some((a) => a.status === 'failed');
  });

  const filesToShow = failingSuites.slice(0, opts.maxFiles);
  for (const suite of filesToShow) {
    const rawName = suite.name;
    let displayPath = '(unknown file)';
    if (rawName) {
      displayPath = path.relative(baseDir, rawName).replace(/\\/g, '/');
      if (displayPath.startsWith('typescript/')) {
        displayPath = displayPath.slice('typescript/'.length);
      }
    }

    const assertions = Array.isArray(suite.assertionResults) ? suite.assertionResults : [];
    const failedAssertions = assertions.filter((a) => a.status === 'failed');

    if (suite.status === 'failed' && assertions.length === 0) {
      const msg = firstCleanLine(suite.message);
      lines.push(`FAIL ${displayPath}`);
      lines.push(`  [suite error]${msg ? ` ${msg}` : ''}`);
      continue;
    }

    lines.push(`FAIL ${displayPath} (${failedAssertions.length} failed)`);
    if (failedAssertions.length === 0 && suite.message) {
      const msg = firstCleanLine(suite.message);
      lines.push(`  [suite error]${msg ? ` ${msg}` : ''}`);
      continue;
    }

    const testsToShow = failedAssertions.slice(0, opts.maxTestsPerFile);
    for (const assertion of testsToShow) {
      const name = assertion.fullName || assertion.title || '(unnamed test)';
      lines.push(`  - ${name}`);
      if (opts.showMessage) {
        const msg = firstCleanLine(assertion.failureMessages?.[0]);
        if (msg) {
          lines.push(`    ${msg}`);
        }
      }
    }

    const hiddenTests = failedAssertions.length - testsToShow.length;
    if (hiddenTests > 0) {
      lines.push(`  ... and ${hiddenTests} more tests`);
    }
  }

  const hiddenFiles = failingSuites.length - filesToShow.length;
  if (hiddenFiles > 0) {
    lines.push(`... and ${hiddenFiles} more files`);
  }

  const ok = failedSuites === 0 && failedTests === 0 && report.success !== false;

  return {
    header,
    lines,
    failedSuites,
    failedTests,
    ok,
  };
}

export function parseGitPorcelainPaths(output: string): string[] {
  const paths: string[] = [];
  for (const line of output.split(/\r?\n/)) {
    if (line.length < 4) {
      continue;
    }
    let rawPath = line.slice(3).trim();
    const arrowIdx = rawPath.lastIndexOf(' -> ');
    if (arrowIdx !== -1) {
      rawPath = rawPath.slice(arrowIdx + 4).trim();
    }
    if (rawPath.startsWith('"') && rawPath.endsWith('"')) {
      rawPath = rawPath.slice(1, -1);
    }
    if (rawPath.length > 0) {
      paths.push(rawPath);
    }
  }
  return paths;
}

export function resolveChangedTestTargets(
  changedPaths: readonly string[],
  existsFn: (absPath: string) => boolean,
  tsDir: string,
): string[] {
  const matched = new Set<string>();

  for (const raw of changedPaths) {
    let rel = raw.replace(/\\/g, '/');
    if (rel.startsWith('./')) {
      rel = rel.slice(2);
    }
    if (rel.startsWith('typescript/')) {
      rel = rel.slice('typescript/'.length);
    }

    if (/^src\/.+\.test\.ts$/.test(rel)) {
      if (existsFn(path.join(tsDir, rel))) {
        matched.add(rel);
      }
      continue;
    }

    const srcMatch = /^src\/(.+)\.ts$/.exec(rel);
    if (srcMatch) {
      const candidate = `src/${srcMatch[1]}.test.ts`;
      if (existsFn(path.join(tsDir, candidate))) {
        matched.add(candidate);
      }
    }
  }

  return Array.from(matched).sort();
}

function collectFilesRecursive(
  dir: string,
  extensions: ReadonlySet<string>,
  skipDirs: ReadonlySet<string>,
  out: string[],
): void {
  if (!fs.existsSync(dir)) {
    return;
  }
  const entries = fs
    .readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!skipDirs.has(entry.name)) {
        collectFilesRecursive(fullPath, extensions, skipDirs, out);
      }
    } else if (entry.isFile()) {
      if (extensions.has(path.extname(entry.name).toLowerCase())) {
        out.push(fullPath);
      }
    }
  }
}

export function checkRepoEol(repoRoot: string): { totalChecked: number; crlfFiles: string[] } {
  const files: string[] = [];

  for (const sub of ['typescript/src', 'typescript/scripts', '.agent', 'bin']) {
    collectFilesRecursive(path.join(repoRoot, sub), EOL_TEXT_EXTENSIONS, EOL_EXCLUDE_DIRS, files);
  }

  const tsRoot = path.join(repoRoot, 'typescript');
  if (fs.existsSync(tsRoot)) {
    for (const entry of fs.readdirSync(tsRoot, { withFileTypes: true })) {
      if (entry.isFile() && EOL_TEXT_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
        files.push(path.join(tsRoot, entry.name));
      }
    }
  }

  for (const entry of fs.readdirSync(repoRoot, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      files.push(path.join(repoRoot, entry.name));
    }
  }

  const crlfFiles: string[] = [];
  for (const file of files) {
    const buf = fs.readFileSync(file);
    for (let i = 0; i < buf.length - 1; i++) {
      if (buf[i] === 0x0d && buf[i + 1] === 0x0a) {
        crlfFiles.push(path.relative(repoRoot, file).replace(/\\/g, '/'));
        break;
      }
    }
  }

  return { totalChecked: files.length, crlfFiles };
}

function collectNegativeGrepFiles(targetAbsPath: string, out: string[]): void {
  const stat = fs.statSync(targetAbsPath);
  if (stat.isFile()) {
    if (NEGATIVE_GREP_EXTENSIONS.has(path.extname(targetAbsPath).toLowerCase())) {
      out.push(targetAbsPath);
    }
    return;
  }
  if (!stat.isDirectory()) {
    return;
  }
  collectFilesRecursive(targetAbsPath, NEGATIVE_GREP_EXTENSIONS, NEGATIVE_GREP_SKIP_DIRS, out);
}

export async function runNegativeGrepGate(
  repoRoot: string,
  specs: NegativeGrepSpec[],
  maxErrors: number,
): Promise<GateResult> {
  const start = Date.now();
  const matches: string[] = [];

  for (const spec of specs) {
    const targetAbsPath = path.resolve(repoRoot, spec.targetPath);
    if (!fs.existsSync(targetAbsPath)) {
      throw new Error(`--negative-grep target path does not exist: ${spec.targetPath}`);
    }
    const regex = new RegExp(spec.pattern);
    const files: string[] = [];
    collectNegativeGrepFiles(targetAbsPath, files);

    for (const filePath of files) {
      const content = fs.readFileSync(filePath, 'utf8');
      const lines = content.split(/\r?\n/);
      const relPath = path.relative(repoRoot, filePath).replace(/\\/g, '/');
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (regex.test(line)) {
          const trimmed = line.trim();
          const clipped = trimmed.length > 140 ? `${trimmed.slice(0, 137)}...` : trimmed;
          matches.push(`${relPath}:${i + 1}: ${clipped}`);
        }
      }
    }
  }

  const durationMs = Date.now() - start;
  if (matches.length === 0) {
    return {
      name: 'negative-grep',
      ok: true,
      durationMs,
      summary: `${specs.length} pattern(s), 0 matches`,
      warningCount: 0,
      errors: [],
    };
  }

  const errors = matches.slice(0, maxErrors);
  if (matches.length > maxErrors) {
    errors.push(`... and ${matches.length - maxErrors} more match(es)`);
  }
  return {
    name: 'negative-grep',
    ok: false,
    durationMs,
    summary: `${matches.length} match(es) across ${specs.length} pattern(s)`,
    warningCount: 0,
    errors,
  };
}

function runCommand(command: string, args: string[], cwd: string): Promise<CommandOutput> {
  return new Promise((resolve) => {
    const start = Date.now();
    const child = spawn(command, args, {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];

    child.stdout.on('data', (chunk: Buffer) => stdoutChunks.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => stderrChunks.push(chunk));

    child.on('error', (err) => {
      resolve({
        code: 1,
        stdout: '',
        stderr: err.message,
        durationMs: Date.now() - start,
      });
    });

    child.on('close', (code) => {
      resolve({
        code: code ?? 1,
        stdout: Buffer.concat(stdoutChunks).toString('utf8'),
        stderr: Buffer.concat(stderrChunks).toString('utf8'),
        durationMs: Date.now() - start,
      });
    });
  });
}

function runNodeScript(scriptPath: string, args: string[], cwd: string): Promise<CommandOutput> {
  return runCommand(process.execPath, [scriptPath, ...args], cwd);
}

function runTsxScript(
  tsDir: string,
  relScriptPath: string,
  args: string[],
): Promise<CommandOutput> {
  const tsxBin = path.join(tsDir, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  return runNodeScript(tsxBin, [relScriptPath, ...args], tsDir);
}

function capLines(lines: string[], maxErrors: number, label = 'line(s)'): string[] {
  const capped = lines.slice(0, maxErrors);
  if (lines.length > maxErrors) {
    capped.push(`... and ${lines.length - maxErrors} more ${label}`);
  }
  return capped;
}

function nonEmptyLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.trim().length > 0);
}

async function runEolGate(repoRoot: string, maxErrors: number): Promise<GateResult> {
  const start = Date.now();
  const { totalChecked, crlfFiles } = checkRepoEol(repoRoot);
  const durationMs = Date.now() - start;

  if (crlfFiles.length > 0) {
    return {
      name: 'eol',
      ok: false,
      durationMs,
      summary: `${crlfFiles.length} file(s) have CRLF line endings (of ${totalChecked} checked)`,
      warningCount: 0,
      errors: capLines(crlfFiles, maxErrors, 'file(s)'),
    };
  }

  return {
    name: 'eol',
    ok: true,
    durationMs,
    summary: `all ${totalChecked} checked files use LF`,
    warningCount: 0,
    errors: [],
  };
}

async function runFeatsLockGate(): Promise<GateResult> {
  const start = Date.now();
  const result = checkFeatsLock();
  return {
    name: 'feats-lock',
    ok: result.ok,
    durationMs: Date.now() - start,
    summary: result.message,
    warningCount: 0,
    errors: result.ok ? [] : [result.message],
  };
}

async function runArmorLockGate(): Promise<GateResult> {
  const start = Date.now();
  const result = checkArmorLock();
  return {
    name: 'armor-lock',
    ok: result.ok,
    durationMs: Date.now() - start,
    summary: result.message,
    warningCount: 0,
    errors: result.ok ? [] : [result.message],
  };
}

async function runMaterialsLockGate(): Promise<GateResult> {
  const start = Date.now();
  const result = checkMaterialsLock();
  return {
    name: 'materials-lock',
    ok: result.ok,
    durationMs: Date.now() - start,
    summary: result.message,
    warningCount: 0,
    errors: result.ok ? [] : [result.message],
  };
}

async function runWeaponsLockGate(): Promise<GateResult> {
  const start = Date.now();
  const result = checkWeaponsLock();
  return {
    name: 'weapons-lock',
    ok: result.ok,
    durationMs: Date.now() - start,
    summary: result.message,
    warningCount: 0,
    errors: result.ok ? [] : [result.message],
  };
}

async function runTypecheckGate(tsDir: string, maxErrors: number): Promise<GateResult> {
  const start = Date.now();
  const tscBin = path.join(tsDir, 'node_modules', 'typescript', 'bin', 'tsc');

  const [main, test] = await Promise.all([
    runNodeScript(tscBin, ['--noEmit', '-p', 'tsconfig.json'], tsDir),
    runNodeScript(tscBin, ['--noEmit', '-p', 'tsconfig.test.json'], tsDir),
  ]);

  const durationMs = Date.now() - start;
  const mainFailed = main.code !== 0;
  const testFailed = test.code !== 0;

  if (!mainFailed && !testFailed) {
    return {
      name: 'typecheck',
      ok: true,
      durationMs,
      summary: '0 errors (tsconfig & tsconfig.test)',
      warningCount: 0,
      errors: [],
    };
  }

  const combinedParts: string[] = [];
  if (mainFailed) {
    combinedParts.push(main.stdout, main.stderr);
  }
  if (testFailed) {
    const uniqueTestStdout = mainFailed
      ? dedupeTypecheckOutput(main.stdout, test.stdout)
      : test.stdout;
    if (uniqueTestStdout.trim()) {
      combinedParts.push(uniqueTestStdout);
    }
    if (test.stderr.trim()) {
      combinedParts.push(test.stderr);
    }
  }

  const grouped = groupTscErrors(combinedParts.join('\n').trim(), maxErrors);
  const summary =
    grouped.totalErrors > 0
      ? `${grouped.totalErrors} ${grouped.totalErrors === 1 ? 'error' : 'errors'}`
      : mainFailed && testFailed
        ? 'tsc --noEmit failed (tsconfig & tsconfig.test)'
        : mainFailed
          ? 'tsc --noEmit -p tsconfig.json failed'
          : 'tsc --noEmit -p tsconfig.test.json failed';

  return {
    name: 'typecheck',
    ok: false,
    durationMs,
    summary,
    warningCount: 0,
    errors: grouped.lines,
  };
}

async function runMonsterUiTypecheckGate(tsDir: string, maxErrors: number): Promise<GateResult> {
  const start = Date.now();
  const monsterUiDir = path.join(tsDir, 'monster_ui');
  const tscBin = path.join(monsterUiDir, 'node_modules', 'typescript', 'bin', 'tsc');

  const [client, server] = await Promise.all([
    runNodeScript(tscBin, ['-p', 'tsconfig.json', '--incremental', '--noEmit'], monsterUiDir),
    runNodeScript(
      tscBin,
      ['-p', 'tsconfig.server.json', '--incremental', '--noEmit'],
      monsterUiDir,
    ),
  ]);

  const durationMs = Date.now() - start;
  const clientFailed = client.code !== 0;
  const serverFailed = server.code !== 0;

  if (!clientFailed && !serverFailed) {
    return {
      name: 'monster-ui-typecheck',
      ok: true,
      durationMs,
      summary: '0 errors (client & server)',
      warningCount: 0,
      errors: [],
    };
  }

  const combinedParts: string[] = [];
  if (clientFailed) {
    combinedParts.push(client.stdout, client.stderr);
  }
  if (serverFailed) {
    combinedParts.push(server.stdout, server.stderr);
  }

  const grouped = groupTscErrors(combinedParts.join('\n').trim(), maxErrors);
  const summary =
    grouped.totalErrors > 0
      ? `${grouped.totalErrors} ${grouped.totalErrors === 1 ? 'error' : 'errors'}`
      : clientFailed && serverFailed
        ? 'monster_ui tsc --noEmit failed (client & server)'
        : clientFailed
          ? 'monster_ui tsc --noEmit -p tsconfig.json failed'
          : 'monster_ui tsc --noEmit -p tsconfig.server.json failed';

  return {
    name: 'monster-ui-typecheck',
    ok: false,
    durationMs,
    summary,
    warningCount: 0,
    errors: grouped.lines,
  };
}

async function runLintGate(
  tsDir: string,
  opts: { maxErrors: number; showWarnings: boolean },
): Promise<GateResult> {
  const eslintBin = path.join(tsDir, 'node_modules', 'eslint', 'bin', 'eslint.js');
  const res = await runNodeScript(
    eslintBin,
    ['src/**/*.ts', 'scripts/**/*.mjs', '--format', 'json'],
    tsDir,
  );

  let parsed: EslintFileResult[];
  try {
    parsed = JSON.parse(res.stdout) as EslintFileResult[];
  } catch {
    const fallback = nonEmptyLines(`${res.stderr}\n${res.stdout}`);
    return {
      name: 'lint',
      ok: false,
      durationMs: res.durationMs,
      summary: `eslint failed (exit code ${res.code})`,
      warningCount: 0,
      errors: capLines(fallback, opts.maxErrors),
    };
  }

  const summary = summarizeEslintJson(parsed, {
    maxErrors: opts.maxErrors,
    showWarnings: opts.showWarnings,
    baseDir: tsDir,
  });

  const ok = res.code === 0 && summary.errorCount === 0;
  const outputLines = ok
    ? opts.showWarnings
      ? summary.warnings
      : []
    : [...summary.errors, ...(opts.showWarnings ? summary.warnings : [])];

  return {
    name: 'lint',
    ok,
    durationMs: res.durationMs,
    summary: summary.summary,
    warningCount: summary.warningCount,
    errors: outputLines,
  };
}

async function runPrettierCheckGate(tsDir: string, maxErrors: number): Promise<GateResult> {
  const prettierBin = path.join(tsDir, 'node_modules', 'prettier', 'bin', 'prettier.cjs');
  const res = await runNodeScript(
    prettierBin,
    ['--list-different', 'src/**/*.ts', 'scripts/**/*.mjs'],
    tsDir,
  );

  const diffFiles = nonEmptyLines(res.stdout).map((line) => line.trim().replace(/\\/g, '/'));
  if (res.code === 0 && diffFiles.length === 0) {
    return {
      name: 'prettier-check',
      ok: true,
      durationMs: res.durationMs,
      summary: 'all checked files formatted cleanly',
      warningCount: 0,
      errors: [],
    };
  }

  if (diffFiles.length === 0) {
    const fallback = nonEmptyLines(`${res.stderr}\n${res.stdout}`);
    return {
      name: 'prettier-check',
      ok: false,
      durationMs: res.durationMs,
      summary: `prettier failed (exit code ${res.code})`,
      warningCount: 0,
      errors: capLines(fallback, maxErrors),
    };
  }

  return {
    name: 'prettier-check',
    ok: false,
    durationMs: res.durationMs,
    summary: `${diffFiles.length} unformatted file(s)`,
    warningCount: 0,
    errors: capLines(diffFiles, maxErrors, 'file(s)'),
  };
}

async function runTestGate(tsDir: string, testPaths: string[]): Promise<GateResult> {
  const vitestBin = path.join(tsDir, 'node_modules', 'vitest', 'vitest.mjs');
  const tmpFile = path.join(
    os.tmpdir(),
    `rise-vitest-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.json`,
  );

  const args = ['run', '--reporter=json', `--outputFile=${tmpFile}`, ...testPaths];

  try {
    const res = await runNodeScript(vitestBin, args, tsDir);
    if (!fs.existsSync(tmpFile)) {
      const combined = nonEmptyLines(`${res.stderr}\n${res.stdout}`).slice(0, 15);
      return {
        name: 'test',
        ok: false,
        durationMs: res.durationMs,
        summary: `vitest exited with code ${res.code} (no JSON report)`,
        warningCount: 0,
        errors: combined,
      };
    }

    const report = JSON.parse(fs.readFileSync(tmpFile, 'utf8')) as VitestJsonReport;
    const vitestSummary = summarizeVitestJson(report, {
      maxFiles: 20,
      maxTestsPerFile: 10,
      showMessage: true,
      baseDir: tsDir,
    });

    const ok = res.code === 0 && vitestSummary.ok;
    return {
      name: 'test',
      ok,
      durationMs: res.durationMs,
      summary: vitestSummary.header,
      warningCount: 0,
      errors: ok ? [] : vitestSummary.lines,
    };
  } finally {
    try {
      if (fs.existsSync(tmpFile)) {
        fs.unlinkSync(tmpFile);
      }
    } catch {
      // ignore cleanup error
    }
  }
}

async function runValidateStaminaGate(tsDir: string, maxErrors: number): Promise<GateResult> {
  const res = await runTsxScript(tsDir, 'src/scripts/validate_stamina.ts', []);
  if (res.code === 0) {
    return {
      name: 'validate:stamina',
      ok: true,
      durationMs: res.durationMs,
      summary: 'stamina OK',
      warningCount: 0,
      errors: [],
    };
  }
  const lines = nonEmptyLines(`${res.stdout}\n${res.stderr}`);
  return {
    name: 'validate:stamina',
    ok: false,
    durationMs: res.durationMs,
    summary: `validate_stamina failed (exit code ${res.code})`,
    warningCount: 0,
    errors: capLines(lines, maxErrors),
  };
}

async function runValidateMonstersGate(tsDir: string, maxErrors: number): Promise<GateResult> {
  const res = await runTsxScript(tsDir, 'src/scripts/validate_monsters.ts', []);
  if (res.code === 0) {
    const summaryLine =
      res.stdout.split(/\r?\n/).find((line) => line.startsWith('Validation complete:')) ??
      'monsters OK';
    return {
      name: 'validate:monsters',
      ok: true,
      durationMs: res.durationMs,
      summary: summaryLine,
      warningCount: 0,
      errors: [],
    };
  }
  const lines = nonEmptyLines(`${res.stdout}\n${res.stderr}`);
  return {
    name: 'validate:monsters',
    ok: false,
    durationMs: res.durationMs,
    summary: `validate_monsters failed (exit code ${res.code})`,
    warningCount: 0,
    errors: capLines(lines, maxErrors),
  };
}

async function runLintLatexGate(tsDir: string, maxErrors: number): Promise<GateResult> {
  const res = await runTsxScript(tsDir, 'src/scripts/lint_latex.ts', []);
  const lines = nonEmptyLines(`${res.stdout}\n${res.stderr}`);
  const summaryLine = [...lines].reverse().find((line) => line.startsWith('Scanned '));

  if (res.code === 0) {
    return {
      name: 'lint:latex',
      ok: true,
      durationMs: res.durationMs,
      summary: summaryLine ?? '0 issues',
      warningCount: 0,
      errors: [],
    };
  }

  const detailLines = summaryLine ? lines.filter((line) => line !== summaryLine) : lines;
  return {
    name: 'lint:latex',
    ok: false,
    durationMs: res.durationMs,
    summary: summaryLine ?? `lint_latex failed (exit code ${res.code})`,
    warningCount: 0,
    errors: capLines(detailLines, maxErrors, 'issue(s)'),
  };
}

export function formatGateResult(result: GateResult, showWarnings: boolean): string[] {
  const status = result.ok ? 'PASS' : 'FAIL';
  const seconds = (result.durationMs / 1000).toFixed(1);
  const lines = [`[${status}] ${result.name} (${seconds}s) — ${result.summary}`];
  if (!result.ok || showWarnings) {
    for (const err of result.errors) {
      lines.push(`  ${err}`);
    }
  }
  return lines;
}

function runGate(
  gate: GateName,
  tsDir: string,
  repoRoot: string,
  args: VerifyArgs,
): Promise<GateResult> {
  switch (gate) {
    case 'eol':
      return runEolGate(repoRoot, args.maxErrors);
    case 'armor-lock':
      return runArmorLockGate();
    case 'feats-lock':
      return runFeatsLockGate();
    case 'materials-lock':
      return runMaterialsLockGate();
    case 'weapons-lock':
      return runWeaponsLockGate();
    case 'typecheck':
      return runTypecheckGate(tsDir, args.maxErrors);
    case 'monster-ui-typecheck':
      return runMonsterUiTypecheckGate(tsDir, args.maxErrors);
    case 'lint':
      return runLintGate(tsDir, {
        maxErrors: args.maxErrors,
        showWarnings: args.showWarnings,
      });
    case 'prettier-check':
      return runPrettierCheckGate(tsDir, args.maxErrors);
    case 'test':
      return runTestGate(tsDir, args.testPaths);
    case 'validate:stamina':
      return runValidateStaminaGate(tsDir, args.maxErrors);
    case 'validate:monsters':
      return runValidateMonstersGate(tsDir, args.maxErrors);
    case 'lint:latex':
      return runLintLatexGate(tsDir, args.maxErrors);
    case 'negative-grep':
      return runNegativeGrepGate(repoRoot, args.negativeGreps, args.maxErrors);
  }
}

async function discoverChangedPaths(repoRoot: string): Promise<string[]> {
  const res = await runCommand('git', ['status', '--porcelain', '-uall'], repoRoot);
  if (res.code !== 0) {
    const detail = `${res.stderr}\n${res.stdout}`.trim();
    throw new Error(`git status --porcelain -uall failed (exit ${res.code}): ${detail}`);
  }
  return parseGitPorcelainPaths(res.stdout);
}

async function main(): Promise<void> {
  const rawArgv = process.argv.slice(2);
  const args = parseVerifyArgs(rawArgv);

  if (args.help) {
    console.log(formatUsage());
    process.exit(0);
  }

  const hasExplicitGates = rawArgv.includes('--gates');

  if (args.changed) {
    const changedPaths = await discoverChangedPaths(REPO_ROOT);
    const matchedTests = resolveChangedTestTargets(
      changedPaths,
      (absPath) => fs.existsSync(absPath),
      TS_ROOT,
    );

    for (const target of matchedTests) {
      if (!args.testPaths.includes(target)) {
        args.testPaths.push(target);
      }
    }

    if (!hasExplicitGates) {
      if (matchedTests.length > 0 || args.testPaths.length > 0) {
        args.gates = ['typecheck', 'test'];
      } else {
        args.gates = ['typecheck'];
        if (!args.json) {
          console.log('[INFO] changed: no matching test files found; running typecheck only.');
        }
      }
    }
  }

  const results = await Promise.all(
    args.gates.map((gate) => runGate(gate, TS_ROOT, REPO_ROOT, args)),
  );
  const ok = results.every((r) => r.ok);

  if (args.json) {
    console.log(JSON.stringify({ ok, gates: results }, null, 2));
  } else {
    for (const result of results) {
      for (const line of formatGateResult(result, args.showWarnings)) {
        console.log(line);
      }
    }
  }

  process.exit(ok ? 0 : 1);
}

const invokedBase =
  typeof process !== 'undefined' && process.argv[1] ? path.basename(process.argv[1]) : '';
if (require.main === module || invokedBase === 'verify.ts' || invokedBase === 'verify.js') {
  main().catch((err) => {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`Error: ${message}`);
    process.exit(1);
  });
}
