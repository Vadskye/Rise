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

function getChangedTsFiles(): Set<string> {
  try {
    const statusOutput = execFileSync('git', ['status', '--porcelain', '--', 'typescript/src'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
    const files = new Set<string>();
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
        const abs = path.resolve(REPO_ROOT, target).toLowerCase();
        if (fs.existsSync(path.resolve(REPO_ROOT, target))) {
          files.add(abs);
        }
      }
    }
    return files;
  } catch {
    return new Set();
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

function gateEol(changedTs: Set<string>): GateResult {
  const targets = Array.from(changedTs).map((p) => p);
  const crlfFiles: string[] = [];
  for (const file of targets) {
    const content = fs.readFileSync(file, 'utf8');
    if (content.includes('\r\n')) {
      crlfFiles.push(path.relative(REPO_ROOT, file));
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
      targets.length === 0
        ? 'No changed TS files to check'
        : `${targets.length} changed TS file(s) use LF`,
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
  if (main.status !== 0) {
    console.error(main.stdout);
    console.error(main.stderr);
    return { gate: 'typecheck', ok: false, summary: 'tsc --noEmit -p tsconfig.json failed' };
  }
  const test = runCommand(bin('npx'), ['tsc', '--noEmit', '-p', 'tsconfig.test.json'], TS_ROOT);
  if (test.status !== 0) {
    console.error(test.stdout);
    console.error(test.stderr);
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

function gateLint(changedTs: Set<string>, allLint: boolean): GateResult {
  const res = runCommand(bin('npx'), ['eslint', 'src/**/*.ts', '-f', 'json'], TS_ROOT);
  if (!res.stdout.trim()) {
    console.error(res.stderr);
    return { gate: 'lint', ok: false, summary: 'ESLint failed to emit JSON output' };
  }

  let parsed: EslintFileResult[];
  try {
    parsed = JSON.parse(res.stdout) as EslintFileResult[];
  } catch {
    console.error(res.stdout.slice(0, 1000));
    console.error(res.stderr);
    return { gate: 'lint', ok: false, summary: 'Failed to parse ESLint JSON output' };
  }

  let blockingErrors = 0;
  let legacyErrors = 0;
  const legacyFiles = new Set<string>();

  for (const fileResult of parsed) {
    if (fileResult.errorCount === 0) {
      continue;
    }
    const lowerPath = path.resolve(fileResult.filePath).toLowerCase();
    const isTest = lowerPath.endsWith('.test.ts');
    const isChanged = changedTs.has(lowerPath);
    const isBlocking = allLint || isTest || isChanged;

    if (isBlocking) {
      const rel = path.relative(REPO_ROOT, fileResult.filePath);
      for (const msg of fileResult.messages) {
        if (msg.severity === 2) {
          blockingErrors++;
          console.error(
            `  ${rel}:${msg.line}:${msg.column} [${msg.ruleId ?? 'eslint'}] ${msg.message}`,
          );
        }
      }
    } else {
      legacyErrors += fileResult.errorCount;
      legacyFiles.add(fileResult.filePath);
    }
  }

  if (blockingErrors > 0) {
    return {
      gate: 'lint',
      ok: false,
      summary: `${blockingErrors} blocking ESLint error(s) (plus ${legacyErrors} pre-existing in ${legacyFiles.size} untouched file(s))`,
    };
  }
  return {
    gate: 'lint',
    ok: true,
    summary:
      legacyErrors > 0
        ? `0 blocking errors (${legacyErrors} pre-existing in ${legacyFiles.size} untouched file(s))`
        : '0 ESLint errors across all files',
  };
}

function gatePrettierCheck(changedTs: Set<string>, allPrettier: boolean): GateResult {
  const res = runCommand(bin('npx'), ['prettier', '--list-different', 'src/**/*.ts'], TS_ROOT);
  const diffFiles = res.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((rel) => path.resolve(TS_ROOT, rel));

  const blocking = allPrettier
    ? diffFiles
    : diffFiles.filter((f) => changedTs.has(f.toLowerCase()));
  const legacyCount = diffFiles.length - blocking.length;

  if (blocking.length > 0) {
    for (const f of blocking) {
      console.error(`  unformatted: ${path.relative(REPO_ROOT, f)}`);
    }
    return {
      gate: 'prettier-check',
      ok: false,
      summary: `${blocking.length} unformatted file(s) (plus ${legacyCount} pre-existing untouched)`,
    };
  }

  return {
    gate: 'prettier-check',
    ok: true,
    summary:
      legacyCount > 0
        ? `0 blocking formatting issues (${legacyCount} pre-existing untouched file(s))`
        : 'All TS files formatted cleanly',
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

main();
