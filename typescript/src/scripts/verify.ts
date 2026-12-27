import { execFileSync, spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { checkFeatsLock } from './extract_feats';

type GateName =
  | 'eol'
  | 'stale-js'
  | 'feats-lock'
  | 'typecheck'
  | 'lint'
  | 'prettier-check'
  | 'test'
  | 'test-isolation'
  | 'validate';

const ALL_GATES: GateName[] = [
  'eol',
  'stale-js',
  'feats-lock',
  'typecheck',
  'lint',
  'prettier-check',
  'test',
  'test-isolation',
  'validate',
];

const TS_ROOT = path.resolve(__dirname, '../..');
const REPO_ROOT = path.resolve(TS_ROOT, '..');
const SRC_ROOT = path.join(TS_ROOT, 'src');

function parseArgs(argv: string[]): { gates: GateName[]; allPrettier: boolean; allLint: boolean } {
  let gates: GateName[] = ALL_GATES;
  let allPrettier = false;
  let allLint = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--gates' && argv[i + 1]) {
      const requested = argv[i + 1]
        .split(',')
        .map((g) => g.trim())
        .filter(Boolean);
      for (const g of requested) {
        if (!ALL_GATES.includes(g as GateName)) {
          console.error(`Unknown gate "${g}". Valid gates: ${ALL_GATES.join(', ')}`);
          process.exit(1);
        }
      }
      gates = requested as GateName[];
      i++;
    } else if (arg === '--all-prettier') {
      allPrettier = true;
    } else if (arg === '--all-lint') {
      allLint = true;
    } else if (arg === '--help' || arg === '-h') {
      console.log(
        `Usage: tsx src/scripts/verify.ts [--gates ${ALL_GATES.join(',')}] [--all-lint] [--all-prettier]`,
      );
      process.exit(0);
    } else {
      console.error(`Unknown option: ${arg}`);
      process.exit(1);
    }
  }

  return { gates, allPrettier, allLint };
}

function collectFiles(dir: string, predicate: (filePath: string) => boolean): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) {
    return results;
  }
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(fullPath, predicate));
    } else if (predicate(fullPath)) {
      results.push(fullPath);
    }
  }
  return results;
}

export interface ChangedTsFile {
  absPath: string;
  relPath: string;
  isNew: boolean;
}

export function parseGitDiffAddedLines(diffOutput: string): Set<number> {
  const lines = new Set<number>();
  const hunkRe = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/;
  for (const line of diffOutput.split(/\r?\n/)) {
    const match = hunkRe.exec(line);
    if (!match) {
      continue;
    }
    const start = Number(match[1]);
    const count = match[2] === undefined ? 1 : Number(match[2]);
    for (let i = 0; i < count; i++) {
      lines.add(start + i);
    }
  }
  return lines;
}

function splitTypecheckBlocks(output: string): string[] {
  const diagnosticStartRe = /^[^\s].*\(\d+,\d+\): (?:error|warning) TS\d+:/;
  const blocks: string[] = [];
  let current: string[] = [];

  for (const line of output.split(/\r?\n/)) {
    if (diagnosticStartRe.test(line)) {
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

function chunkItems(items: string[], maxItems = 50): string[][] {
  const chunks: string[][] = [];
  for (let i = 0; i < items.length; i += maxItems) {
    chunks.push(items.slice(i, i + maxItems));
  }
  return chunks;
}

function getChangedTsFiles(): ChangedTsFile[] {
  try {
    const statusOutput = execFileSync(
      'git',
      ['status', '--porcelain', '-uall', '--', 'typescript/src'],
      {
        cwd: REPO_ROOT,
        encoding: 'utf8',
      },
    );
    const files: ChangedTsFile[] = [];
    for (const line of statusOutput.split(/\r?\n/)) {
      if (!line.trim()) {
        continue;
      }
      const status = line.slice(0, 2);
      if (status.includes('D')) {
        continue;
      }
      const rawFile = line.slice(3).trim();
      const target = rawFile.includes(' -> ') ? rawFile.split(' -> ').pop()! : rawFile;
      if (target.endsWith('.ts')) {
        const absPath = path.resolve(REPO_ROOT, target);
        if (fs.existsSync(absPath)) {
          files.push({
            absPath,
            relPath: path.relative(TS_ROOT, absPath).replace(/\\/g, '/'),
            isNew: status.includes('?') || status.includes('A'),
          });
        }
      }
    }
    return files;
  } catch {
    return [];
  }
}

function getChangedLineNumbers(absPath: string): Set<number> | null {
  try {
    const relToRepo = path.relative(REPO_ROOT, absPath).replace(/\\/g, '/');
    const diffOutput = execFileSync('git', ['diff', '-U0', 'HEAD', '--', relToRepo], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
    return parseGitDiffAddedLines(diffOutput);
  } catch {
    return null;
  }
}

function runCommand(
  cmd: string,
  args: string[],
  cwd: string,
): { status: number; stdout: string; stderr: string } {
  const useShell = process.platform === 'win32' && /\.(cmd|bat)$/i.test(cmd);
  const res = spawnSync(cmd, args, {
    cwd,
    encoding: 'utf8',
    shell: useShell,
    maxBuffer: 20 * 1024 * 1024,
  });
  return {
    status: res.status ?? 1,
    stdout: res.stdout ?? '',
    stderr: res.stderr ?? '',
  };
}

function bin(name: string): string {
  return process.platform === 'win32' ? `${name}.cmd` : name;
}

interface GateResult {
  gate: GateName;
  ok: boolean;
  summary: string;
}

function gateStaleJs(): GateResult {
  const stale = collectFiles(SRC_ROOT, (p) => p.endsWith('.js') || p.endsWith('.js.map'));
  if (stale.length > 0) {
    for (const file of stale) {
      console.error(`  stale artifact: ${path.relative(REPO_ROOT, file)}`);
    }
    return {
      gate: 'stale-js',
      ok: false,
      summary: `${stale.length} stale .js/.js.map file(s) in typescript/src/`,
    };
  }
  return { gate: 'stale-js', ok: true, summary: 'No stale .js/.js.map files in typescript/src/' };
}

function gateEol(changedTs: ChangedTsFile[]): GateResult {
  const crlfFiles: string[] = [];
  for (const file of changedTs) {
    const content = fs.readFileSync(file.absPath, 'utf8');
    if (content.includes('\r\n')) {
      crlfFiles.push(path.relative(REPO_ROOT, file.absPath));
    }
  }
  if (crlfFiles.length > 0) {
    for (const f of crlfFiles) {
      console.error(`  CRLF detected in changed file: ${f}`);
    }
    return {
      gate: 'eol',
      ok: false,
      summary: `${crlfFiles.length} changed file(s) have CRLF line endings`,
    };
  }
  return {
    gate: 'eol',
    ok: true,
    summary:
      changedTs.length === 0
        ? 'No changed TS files to check'
        : `${changedTs.length} changed TS file(s) use LF`,
  };
}

function gateFeatsLock(): GateResult {
  const result = checkFeatsLock();
  return {
    gate: 'feats-lock',
    ok: result.ok,
    summary: result.message,
  };
}

function gateTypecheck(): GateResult {
  const main = runCommand(bin('npx'), ['tsc', '--noEmit', '-p', 'tsconfig.json'], TS_ROOT);
  const test = runCommand(bin('npx'), ['tsc', '--noEmit', '-p', 'tsconfig.test.json'], TS_ROOT);

  const mainFailed = main.status !== 0;
  const testFailed = test.status !== 0;

  if (mainFailed) {
    if (main.stdout.trim()) {
      console.error(main.stdout.trimEnd());
    }
    if (main.stderr.trim()) {
      console.error(main.stderr.trimEnd());
    }
  }

  let hasAdditionalTestErrors = false;
  if (testFailed) {
    const uniqueTestStdout = mainFailed
      ? dedupeTypecheckOutput(main.stdout, test.stdout)
      : test.stdout;
    if (uniqueTestStdout.trim()) {
      hasAdditionalTestErrors = true;
      console.error(uniqueTestStdout.trimEnd());
    }
    if (test.stderr.trim()) {
      hasAdditionalTestErrors = true;
      console.error(test.stderr.trimEnd());
    }
  }

  if (mainFailed && testFailed) {
    return {
      gate: 'typecheck',
      ok: false,
      summary: hasAdditionalTestErrors
        ? 'tsc --noEmit failed (tsconfig.json & tsconfig.test.json)'
        : 'tsc --noEmit failed (tsconfig.json; no additional errors in tsconfig.test.json)',
    };
  }
  if (mainFailed) {
    return { gate: 'typecheck', ok: false, summary: 'tsc --noEmit -p tsconfig.json failed' };
  }
  if (testFailed) {
    return { gate: 'typecheck', ok: false, summary: 'tsc --noEmit -p tsconfig.test.json failed' };
  }
  return { gate: 'typecheck', ok: true, summary: 'tsc --noEmit clean (tsconfig & tsconfig.test)' };
}

interface EslintFileResult {
  filePath: string;
  errorCount: number;
  messages: {
    line: number;
    column: number;
    ruleId: string | null;
    message: string;
    severity: number;
  }[];
}

function gateLint(changedTs: ChangedTsFile[], allLint: boolean): GateResult {
  if (!allLint && changedTs.length === 0) {
    return { gate: 'lint', ok: true, summary: 'No changed TS files to lint' };
  }

  const changedByLowerAbs = new Map(changedTs.map((f) => [f.absPath.toLowerCase(), f]));
  const fileBatches = allLint ? [['src/**/*.ts']] : chunkItems(changedTs.map((f) => f.relPath));
  const parsed: EslintFileResult[] = [];

  for (const batch of fileBatches) {
    const res = runCommand(bin('npx'), ['eslint', ...batch, '-f', 'json'], TS_ROOT);
    if (!res.stdout.trim()) {
      console.error(res.stderr);
      return { gate: 'lint', ok: false, summary: 'ESLint failed to emit JSON output' };
    }
    try {
      parsed.push(...(JSON.parse(res.stdout) as EslintFileResult[]));
    } catch {
      console.error(res.stdout.slice(0, 1000));
      console.error(res.stderr);
      return { gate: 'lint', ok: false, summary: 'Failed to parse ESLint JSON output' };
    }
  }

  let blockingErrors = 0;
  let legacyErrors = 0;
  const legacyFiles = new Set<string>();

  for (const fileResult of parsed) {
    if (fileResult.errorCount === 0) {
      continue;
    }
    const lowerPath = path.resolve(fileResult.filePath).toLowerCase();
    const changedInfo = changedByLowerAbs.get(lowerPath);
    const fullFileBlocking = allLint || (changedInfo?.isNew ?? false);
    const changedLines =
      !fullFileBlocking && changedInfo ? getChangedLineNumbers(changedInfo.absPath) : null;
    const rel = path.relative(REPO_ROOT, fileResult.filePath);

    for (const msg of fileResult.messages) {
      if (msg.severity !== 2) {
        continue;
      }
      const isBlocking =
        fullFileBlocking ||
        (changedInfo !== undefined && (changedLines === null || changedLines.has(msg.line)));
      if (isBlocking) {
        blockingErrors++;
        console.error(
          `  ${rel}:${msg.line}:${msg.column} [${msg.ruleId ?? 'eslint'}] ${msg.message}`,
        );
      } else {
        legacyErrors++;
        legacyFiles.add(fileResult.filePath);
      }
    }
  }

  if (blockingErrors > 0) {
    const legacyNote =
      legacyErrors > 0
        ? ` (plus ${legacyErrors} pre-existing on untouched lines in ${legacyFiles.size} file(s))`
        : '';
    return {
      gate: 'lint',
      ok: false,
      summary: `${blockingErrors} blocking ESLint error(s)${legacyNote}`,
    };
  }
  return {
    gate: 'lint',
    ok: true,
    summary:
      legacyErrors > 0
        ? `0 blocking errors (${legacyErrors} pre-existing on untouched lines in ${legacyFiles.size} file(s))`
        : allLint
          ? '0 ESLint errors across all files'
          : `0 blocking ESLint errors across ${changedTs.length} changed file(s)`,
  };
}

function gatePrettierCheck(changedTs: ChangedTsFile[], allPrettier: boolean): GateResult {
  if (!allPrettier && changedTs.length === 0) {
    return { gate: 'prettier-check', ok: true, summary: 'No changed TS files to format-check' };
  }

  const fileBatches = allPrettier ? [['src/**/*.ts']] : chunkItems(changedTs.map((f) => f.relPath));
  const diffFiles: string[] = [];

  for (const batch of fileBatches) {
    const res = runCommand(bin('npx'), ['prettier', '--list-different', ...batch], TS_ROOT);
    const batchFiles = res.stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((rel) => path.resolve(TS_ROOT, rel));
    if (res.status !== 0 && batchFiles.length === 0) {
      console.error(res.stderr);
      return { gate: 'prettier-check', ok: false, summary: 'prettier --list-different failed' };
    }
    diffFiles.push(...batchFiles);
  }

  if (diffFiles.length > 0) {
    for (const f of diffFiles) {
      console.error(`  unformatted: ${path.relative(REPO_ROOT, f)}`);
    }
    return {
      gate: 'prettier-check',
      ok: false,
      summary: `${diffFiles.length} unformatted file(s)`,
    };
  }

  return {
    gate: 'prettier-check',
    ok: true,
    summary: allPrettier
      ? 'All TS files formatted cleanly'
      : `${changedTs.length} changed TS file(s) formatted cleanly`,
  };
}

function gateTestIsolation(): GateResult {
  const testFiles = collectFiles(SRC_ROOT, (p) => p.endsWith('.test.ts'));
  const missing: string[] = [];

  for (const file of testFiles) {
    const content = fs.readFileSync(file, 'utf8');
    if (content.includes('StockCharacters') && !content.includes('clearAllCharacterSheets')) {
      missing.push(path.relative(REPO_ROOT, file));
    }
  }

  if (missing.length > 0) {
    for (const f of missing) {
      console.error(`  missing clearAllCharacterSheets(): ${f}`);
    }
    return {
      gate: 'test-isolation',
      ok: false,
      summary: `${missing.length} StockCharacters test file(s) missing clearAllCharacterSheets()`,
    };
  }
  return {
    gate: 'test-isolation',
    ok: true,
    summary: 'All StockCharacters tests call clearAllCharacterSheets()',
  };
}

function gateTest(): GateResult {
  const vitest = runCommand(bin('npx'), ['vitest', 'run', '--reporter=minimal'], TS_ROOT);
  if (vitest.status !== 0) {
    console.error(vitest.stdout.slice(-4000));
    console.error(vitest.stderr.slice(-2000));
    return { gate: 'test', ok: false, summary: 'vitest test suite failed' };
  }
  const tail = vitest.stdout.trim().split(/\r?\n/).slice(-5).join(' | ');
  return { gate: 'test', ok: true, summary: tail || 'vitest tests passed' };
}

function gateValidate(): GateResult {
  const stamina = runCommand(bin('npx'), ['tsx', 'src/scripts/validate_stamina.ts'], TS_ROOT);
  if (stamina.status !== 0) {
    console.error(stamina.stdout);
    console.error(stamina.stderr);
    return { gate: 'validate', ok: false, summary: 'validate_stamina failed' };
  }

  const monsters = runCommand(bin('npx'), ['tsx', 'src/scripts/validate_monsters.ts'], TS_ROOT);
  if (monsters.status !== 0) {
    console.error(monsters.stdout.slice(-4000));
    console.error(monsters.stderr.slice(-2000));
    return { gate: 'validate', ok: false, summary: 'validate_monsters failed' };
  }

  const monsterSummary =
    monsters.stdout.split(/\r?\n/).find((line) => line.startsWith('Validation complete:')) ??
    'monsters OK';

  return { gate: 'validate', ok: true, summary: `stamina OK; ${monsterSummary}` };
}

function main(): void {
  const { gates, allPrettier, allLint } = parseArgs(process.argv.slice(2));
  const changedTs = getChangedTsFiles();
  const results: GateResult[] = [];

  for (const gate of gates) {
    let result: GateResult;
    switch (gate) {
      case 'eol':
        result = gateEol(changedTs);
        break;
      case 'stale-js':
        result = gateStaleJs();
        break;
      case 'feats-lock':
        result = gateFeatsLock();
        break;
      case 'typecheck':
        result = gateTypecheck();
        break;
      case 'lint':
        result = gateLint(changedTs, allLint);
        break;
      case 'prettier-check':
        result = gatePrettierCheck(changedTs, allPrettier);
        break;
      case 'test-isolation':
        result = gateTestIsolation();
        break;
      case 'test':
        result = gateTest();
        break;
      case 'validate':
        result = gateValidate();
        break;
    }
    results.push(result);
    const mark = result.ok ? 'PASS' : 'FAIL';
    console.log(`[${mark}] ${result.gate}: ${result.summary}`);
  }

  const failed = results.filter((r) => !r.ok);
  if (failed.length > 0) {
    console.error(`\nverify failed: ${failed.length}/${results.length} gate(s) failed.`);
    process.exit(1);
  }
  console.log(`\nverify passed: ${results.length}/${results.length} gate(s) green.`);
}

if (require.main === module) {
  main();
}
