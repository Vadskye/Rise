import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  checkRepoEol,
  dedupeTypecheckOutput,
  DEFAULT_GATES,
  formatGateResult,
  groupTscErrors,
  parseGitPorcelainPaths,
  parseVerifyArgs,
  resolveChangedTestTargets,
  runNegativeGrepGate,
  summarizeEslintJson,
  summarizeVitestJson,
} from './verify';

describe('verify', () => {
  describe('parseVerifyArgs', () => {
    it('uses default gates when no flags are passed', () => {
      const parsed = parseVerifyArgs([]);
      expect(parsed.gates).toEqual([...DEFAULT_GATES]);
      expect(parsed.testPaths).toEqual([]);
      expect(parsed.negativeGreps).toEqual([]);
      expect(parsed.changed).toBe(false);
      expect(parsed.showWarnings).toBe(false);
      expect(parsed.maxErrors).toBe(15);
      expect(parsed.json).toBe(false);
      expect(parsed.help).toBe(false);
    });

    it('parses --changed with default typecheck gate and honors explicit --gates', () => {
      const onlyChanged = parseVerifyArgs(['--changed']);
      expect(onlyChanged.changed).toBe(true);
      expect(onlyChanged.gates).toEqual(['typecheck']);

      const withGates = parseVerifyArgs(['--changed', '--gates', 'eol,typecheck']);
      expect(withGates.changed).toBe(true);
      expect(withGates.gates).toEqual(['eol', 'typecheck']);
    });

    it('parses --gates, deduplicates, accepts lint:latex, and rejects unknown gates', () => {
      const parsed = parseVerifyArgs([
        '--gates',
        'eol,typecheck,eol,validate:stamina,validate:monsters,lint:latex',
      ]);
      expect(parsed.gates).toEqual([
        'eol',
        'typecheck',
        'validate:stamina',
        'validate:monsters',
        'lint:latex',
      ]);
      expect(() => parseVerifyArgs(['--gates', 'unknown'])).toThrow(/Unknown gate/);
      expect(() => parseVerifyArgs(['--gates', 'stale-js'])).toThrow(/Unknown gate/);
      expect(() => parseVerifyArgs(['--gates', 'test-isolation'])).toThrow(/Unknown gate/);
    });

    it('implies test gate when --test-path is passed', () => {
      const onlyTest = parseVerifyArgs([
        '--test-path',
        'src/a.test.ts',
        '--test-path',
        'src/b.test.ts',
      ]);
      expect(onlyTest.gates).toEqual(['test']);
      expect(onlyTest.testPaths).toEqual(['src/a.test.ts', 'src/b.test.ts']);

      const combined = parseVerifyArgs([
        '--gates',
        'eol',
        '--test-path',
        'src/a.test.ts',
        '--show-warnings',
        '--max-errors',
        '5',
        '--json',
      ]);
      expect(combined.gates).toEqual(['eol', 'test']);
      expect(combined.showWarnings).toBe(true);
      expect(combined.maxErrors).toBe(5);
      expect(combined.json).toBe(true);
    });

    it('parses repeatable --negative-grep specs and implies only negative-grep gate', () => {
      const parsed = parseVerifyArgs([
        '--negative-grep',
        'typescript/src=foo=bar|baz',
        '--negative-grep',
        'comprehensive_codex=qux',
      ]);
      expect(parsed.gates).toEqual(['negative-grep']);
      expect(parsed.negativeGreps).toEqual([
        { targetPath: 'typescript/src', pattern: 'foo=bar|baz' },
        { targetPath: 'comprehensive_codex', pattern: 'qux' },
      ]);
    });

    it('combines --gates with --negative-grep when both are passed', () => {
      const parsed = parseVerifyArgs([
        '--gates',
        'eol',
        '--negative-grep',
        'typescript/src=forbiddenSymbol',
      ]);
      expect(parsed.gates).toEqual(['eol', 'negative-grep']);
    });

    it('rejects malformed --negative-grep specs and invalid regexes', () => {
      expect(() => parseVerifyArgs(['--negative-grep', 'no-equals-sign'])).toThrow(
        /Expected <path>=<regex>/,
      );
      expect(() => parseVerifyArgs(['--negative-grep', '=pattern'])).toThrow(
        /Expected <path>=<regex>/,
      );
      expect(() => parseVerifyArgs(['--negative-grep', 'dir='])).toThrow(/Expected <path>=<regex>/);
      expect(() => parseVerifyArgs(['--negative-grep', 'dir=[unclosed'])).toThrow(/Invalid regex/);
    });

    it('rejects invalid --max-errors and supports --help', () => {
      expect(() => parseVerifyArgs(['--max-errors', '-1'])).toThrow(/non-negative integer/);
      expect(() => parseVerifyArgs(['--max-errors', 'abc'])).toThrow(/non-negative integer/);
      expect(parseVerifyArgs(['--help']).help).toBe(true);
      expect(parseVerifyArgs(['-h']).help).toBe(true);
    });
  });

  describe('resolveChangedTestTargets', () => {
    const tsDir = '/repo/typescript';
    const norm = (p: string) => p.replace(/\\/g, '/');

    it('includes direct changed test files that exist and skips missing ones', () => {
      const existing = new Set([
        '/repo/typescript/src/scripts/verify.test.ts',
        '/repo/typescript/src/combat/dice.test.ts',
      ]);
      const targets = resolveChangedTestTargets(
        [
          'typescript/src/scripts/verify.test.ts',
          'typescript\\src\\combat\\dice.test.ts',
          'typescript/src/missing.test.ts',
        ],
        (absPath) => existing.has(norm(absPath)),
        tsDir,
      );
      expect(targets).toEqual(['src/combat/dice.test.ts', 'src/scripts/verify.test.ts']);
    });

    it('maps src/**/*.ts to co-located .test.ts files, deduplicates, and sorts', () => {
      const existing = new Set([
        '/repo/typescript/src/scripts/verify.test.ts',
        '/repo/typescript/src/combat/dice.test.ts',
      ]);
      const targets = resolveChangedTestTargets(
        [
          'typescript/src/scripts/verify.ts',
          'typescript/src/scripts/verify.test.ts',
          'typescript/src/combat/dice.ts',
          'typescript/src/combat/no_test.ts',
          'comprehensive_codex/Combat.tex',
        ],
        (absPath) => existing.has(norm(absPath)),
        tsDir,
      );
      expect(targets).toEqual(['src/combat/dice.test.ts', 'src/scripts/verify.test.ts']);
    });
  });

  describe('parseGitPorcelainPaths', () => {
    it('parses modified, untracked, and rename lines (taking new path)', () => {
      const output = [
        ' M typescript/src/scripts/verify.ts',
        '?? typescript/src/scripts/verify.test.ts',
        'R  typescript/src/old_name.ts -> typescript/src/new_name.ts',
        'R  "typescript/src/old file.ts" -> "typescript/src/new file.ts"',
      ].join('\n');
      expect(parseGitPorcelainPaths(output)).toEqual([
        'typescript/src/scripts/verify.ts',
        'typescript/src/scripts/verify.test.ts',
        'typescript/src/new_name.ts',
        'typescript/src/new file.ts',
      ]);
    });
  });

  describe('checkRepoEol', () => {
    let tmpDir: string;

    beforeEach(() => {
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rise-eol-'));
    });

    afterEach(() => {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    });

    it('detects CRLF files across target directories and root markdown while skipping excluded dirs', () => {
      fs.mkdirSync(path.join(tmpDir, 'typescript', 'src', 'node_modules'), { recursive: true });
      fs.mkdirSync(path.join(tmpDir, 'typescript', 'scripts'), { recursive: true });
      fs.mkdirSync(path.join(tmpDir, '.agent'), { recursive: true });
      fs.writeFileSync(path.join(tmpDir, 'typescript', 'src', 'lf.ts'), 'const a = 1;\n', 'utf8');
      fs.writeFileSync(
        path.join(tmpDir, 'typescript', 'src', 'crlf.ts'),
        'const b = 2;\r\n',
        'utf8',
      );
      fs.writeFileSync(
        path.join(tmpDir, 'typescript', 'scripts', 'sample.mjs'),
        'export const s = 1;\r\n',
        'utf8',
      );
      fs.writeFileSync(
        path.join(tmpDir, 'typescript', 'src', 'node_modules', 'skip.ts'),
        'const c = 3;\r\n',
        'utf8',
      );
      fs.writeFileSync(path.join(tmpDir, 'typescript', 'package.json'), '{}\n', 'utf8');
      fs.writeFileSync(path.join(tmpDir, '.agent', 'note.md'), 'line\r\n', 'utf8');
      fs.writeFileSync(path.join(tmpDir, 'README.md'), 'ok\n', 'utf8');

      const result = checkRepoEol(tmpDir);
      expect(result.totalChecked).toBe(6);
      expect(result.crlfFiles).toEqual([
        'typescript/src/crlf.ts',
        'typescript/scripts/sample.mjs',
        '.agent/note.md',
      ]);
    });
  });

  describe('runNegativeGrepGate', () => {
    let tmpDir: string;

    beforeEach(() => {
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rise-neg-grep-'));
    });

    afterEach(() => {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    });

    it('passes with 0 matches while skipping ignored directories and binary extensions', async () => {
      fs.mkdirSync(path.join(tmpDir, 'src', 'node_modules'), { recursive: true });
      fs.mkdirSync(path.join(tmpDir, 'src', 'dist'), { recursive: true });
      fs.writeFileSync(path.join(tmpDir, 'src', 'clean.ts'), 'const ok = 1;\n', 'utf8');
      fs.writeFileSync(
        path.join(tmpDir, 'src', 'node_modules', 'ignored.ts'),
        'bannedToken\n',
        'utf8',
      );
      fs.writeFileSync(path.join(tmpDir, 'src', 'dist', 'ignored.js'), 'bannedToken\n', 'utf8');
      fs.writeFileSync(path.join(tmpDir, 'src', 'sprite.png'), 'bannedToken\n', 'utf8');

      const res = await runNegativeGrepGate(
        tmpDir,
        [{ targetPath: 'src', pattern: 'bannedToken' }],
        10,
      );
      expect(res.name).toBe('negative-grep');
      expect(res.ok).toBe(true);
      expect(res.summary).toBe('1 pattern(s), 0 matches');
      expect(res.errors).toEqual([]);
    });

    it('fails with relPath:lineNo entries and caps lines at maxErrors', async () => {
      fs.mkdirSync(path.join(tmpDir, 'src'), { recursive: true });
      fs.writeFileSync(
        path.join(tmpDir, 'src', 'bad.ts'),
        ['const a = 1;', '  bannedToken(1);', 'bannedToken(2);'].join('\n'),
        'utf8',
      );

      const res = await runNegativeGrepGate(
        tmpDir,
        [{ targetPath: 'src', pattern: 'bannedToken' }],
        1,
      );
      expect(res.ok).toBe(false);
      expect(res.summary).toBe('2 match(es) across 1 pattern(s)');
      expect(res.errors).toEqual(['src/bad.ts:2: bannedToken(1);', '... and 1 more match(es)']);
    });

    it('fails fast when target path does not exist', async () => {
      await expect(
        runNegativeGrepGate(tmpDir, [{ targetPath: 'missing/dir', pattern: 'foo' }], 10),
      ).rejects.toThrow(/does not exist/);
    });
  });

  describe('dedupeTypecheckOutput', () => {
    it('drops diagnostic blocks already reported by tsconfig.json', () => {
      const base = [
        "src/a.ts(10,5): error TS2322: Type 'string' is not assignable to type 'number'.",
        "src/b.ts(3,1): error TS2304: Cannot find name 'foo'.",
      ].join('\n');
      const test = [
        "src/a.ts(10,5): error TS2322: Type 'string' is not assignable to type 'number'.",
        "src/a.test.ts(8,2): error TS2345: Argument of type 'number' is not assignable.",
      ].join('\n');
      expect(dedupeTypecheckOutput(base, test)).toBe(
        "src/a.test.ts(8,2): error TS2345: Argument of type 'number' is not assignable.",
      );
    });

    it('preserves multi-line continuation lines for unique test diagnostics', () => {
      const base = 'src/a.ts(1,1): error TS2322: Shared error.';
      const test = [
        'src/a.ts(1,1): error TS2322: Shared error.',
        'src/a.test.ts(4,1): error TS2322: Unique error.',
        "  Property 'x' is missing in type '{}'.",
      ].join('\n');
      expect(dedupeTypecheckOutput(base, test)).toBe(
        [
          'src/a.test.ts(4,1): error TS2322: Unique error.',
          "  Property 'x' is missing in type '{}'.",
        ].join('\n'),
      );
    });
  });

  describe('groupTscErrors', () => {
    it('groups errors by file with count and first error line, capped by maxErrors', () => {
      const output = [
        "src/combat/a.ts(10,5): error TS2322: Type 'string' is not assignable to type 'number'.",
        "src/combat/a.ts(20,3): error TS2345: Argument of type 'null' is not assignable.",
        "src/combat/b.ts(4,1): error TS2304: Cannot find name 'foo'.",
        "src/combat/c.ts(8,2): error TS2551: Property 'bar' does not exist.",
      ].join('\n');

      const grouped = groupTscErrors(output, 2);
      expect(grouped.totalErrors).toBe(4);
      expect(grouped.lines).toEqual([
        "src/combat/a.ts: 2 errors — TS2322: Type 'string' is not assignable to type 'number'. (line 10)",
        "src/combat/b.ts: 1 error — TS2304: Cannot find name 'foo'. (line 4)",
        '... and 1 more error group(s)',
      ]);
    });
  });

  describe('summarizeEslintJson', () => {
    const sampleResults = [
      {
        filePath: 'c:/repo/typescript/src/a.test.ts',
        errorCount: 1,
        warningCount: 2,
        messages: [
          {
            severity: 1,
            ruleId: 'no-unused-vars',
            message: 'Unused a',
            line: 3,
            column: 7,
          },
          {
            severity: 2,
            ruleId: 'no-undef',
            message: 'foo is not defined',
            line: 5,
            column: 1,
          },
          {
            severity: 1,
            ruleId: 'no-console',
            message: 'Unexpected console',
            line: 8,
            column: 1,
          },
        ],
      },
    ];

    it('suppresses warning text unless showWarnings is true', () => {
      const hidden = summarizeEslintJson(sampleResults, {
        maxErrors: 10,
        showWarnings: false,
        baseDir: 'c:/repo/typescript',
      });
      expect(hidden.errorCount).toBe(1);
      expect(hidden.warningCount).toBe(2);
      expect(hidden.summary).toBe('1 error, 2 warnings');
      expect(hidden.errors).toEqual(['src/a.test.ts:5:1: foo is not defined (no-undef)']);
      expect(hidden.warnings).toEqual([]);

      const shown = summarizeEslintJson(sampleResults, {
        maxErrors: 10,
        showWarnings: true,
        baseDir: 'c:/repo/typescript',
      });
      expect(shown.warnings).toEqual([
        '[warn] src/a.test.ts:3:7: Unused a (no-unused-vars)',
        '[warn] src/a.test.ts:8:1: Unexpected console (no-console)',
      ]);
    });

    it('formats passing gate line with count only', () => {
      const lines = formatGateResult(
        {
          name: 'lint',
          ok: true,
          durationMs: 2400,
          summary: '0 errors, 12 warnings',
          warningCount: 12,
          errors: ['[warn] hidden when showWarnings=false'],
        },
        false,
      );
      expect(lines).toEqual(['[PASS] lint (2.4s) — 0 errors, 12 warnings']);
    });
  });

  describe('summarizeVitestJson', () => {
    it('summarizes passing reports as ok=true with no failure lines', () => {
      const result = summarizeVitestJson(
        {
          numPassedTestSuites: 2,
          numFailedTestSuites: 0,
          numTotalTestSuites: 2,
          numPassedTests: 10,
          numFailedTests: 0,
          numPendingTests: 1,
          numTotalTests: 11,
          success: true,
          testResults: [],
        },
        { maxFiles: 20, maxTestsPerFile: 10, showMessage: true },
      );

      expect(result.ok).toBe(true);
      expect(result.lines).toEqual([]);
      expect(result.header).toBe(
        'Suites: 2 passed, 0 failed, 2 total | Tests: 10 passed, 0 failed, 1 skipped/pending, 11 total',
      );
    });

    it('strips ANSI codes, truncates messages, and handles suite errors with empty assertionResults', () => {
      const esc = String.fromCharCode(27);
      const longMsg = `${esc}[31mError: ${'x'.repeat(200)}${esc}[0m\nsecond line`;
      const result = summarizeVitestJson(
        {
          numPassedTestSuites: 0,
          numFailedTestSuites: 2,
          numTotalTestSuites: 2,
          numPassedTests: 1,
          numFailedTests: 1,
          numTotalTests: 2,
          success: false,
          testResults: [
            {
              name: `${process.cwd()}/typescript/src/suite_err.test.ts`,
              status: 'failed',
              message: `${esc}[31mFailed to load module${esc}[0m`,
              assertionResults: [],
            },
            {
              name: `${process.cwd()}/typescript/src/sample.test.ts`,
              status: 'failed',
              assertionResults: [
                { fullName: 'adds numbers', status: 'passed' },
                {
                  fullName: 'subtracts numbers',
                  status: 'failed',
                  failureMessages: [longMsg],
                },
              ],
            },
          ],
        },
        { maxFiles: 20, maxTestsPerFile: 10, showMessage: true },
      );

      expect(result.ok).toBe(false);
      expect(result.lines[0]).toBe('FAIL src/suite_err.test.ts');
      expect(result.lines[1]).toBe('  [suite error] Failed to load module');
      expect(result.lines[2]).toBe('FAIL src/sample.test.ts (1 failed)');
      expect(result.lines[3]).toBe('  - subtracts numbers');
      expect(result.lines[4]).not.toContain(esc);
      expect(result.lines[4].trim().length).toBe(160);
      expect(result.lines[4].endsWith('...')).toBe(true);
    });
  });
});
