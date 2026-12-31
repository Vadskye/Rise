import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

interface SourceState {
  fileCount: number;
  newestMtimeMs: number;
}

interface BuildStamp {
  fileCount: number;
  newestSourceMtimeMs: number;
  tsconfigMtimeMs: number;
}

interface ParsedCliArgs {
  buildOnly: boolean;
  forceBuild: boolean;
  entry: string | null;
  scriptArgs: string[];
}

interface RunCompiledOptions {
  projectRoot: string;
  argv: string[];
  cwd?: string;
  tscBin?: string;
  tscAliasBin?: string;
  nodeExecPath?: string;
  execScript?: (scriptPath: string, args: string[], cwd: string) => number;
}

interface RunCompiledModule {
  normalizeScriptEntry(rawEntry: string): string;
  resolveEntryPath(projectRoot: string, rawEntry: string): string;
  scanSourceState(srcDir: string): SourceState;
  readBuildStamp(stampPath: string): BuildStamp | null;
  writeBuildStamp(stampPath: string, stamp: BuildStamp): void;
  needsRebuild(params: { projectRoot: string; entryPath: string | null; forceBuild: boolean }): {
    rebuild: boolean;
    reason: string;
    nextStamp: BuildStamp;
  };
  parseCliArgs(argv: string[]): ParsedCliArgs;
  runCompiled(options: RunCompiledOptions): number;
}

interface RecordedCall {
  scriptPath: string;
  args: string[];
  cwd: string;
}

let mod: RunCompiledModule;

beforeAll(async () => {
  const modulePath = path.resolve(process.cwd(), 'scripts', 'run_compiled.mjs');
  mod = (await import(/* @vite-ignore */ pathToFileURL(modulePath).href)) as RunCompiledModule;
});

function writeFile(filePath: string, content: string, mtimeSec?: number): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
  if (mtimeSec !== undefined) {
    const dt = new Date(mtimeSec * 1000);
    fs.utimesSync(filePath, dt, dt);
  }
}

describe('run_compiled.mjs', () => {
  let tmpRoot: string;
  let projectRoot: string;
  let callerCwd: string;
  let tscBin: string;
  let tscAliasBin: string;
  let stampPath: string;
  let tsbuildInfoPath: string;

  beforeEach(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'rise-run-compiled-'));
    projectRoot = path.join(tmpRoot, 'project');
    callerCwd = path.join(tmpRoot, 'caller');
    tscBin = path.join(projectRoot, 'fake-tsc.js');
    tscAliasBin = path.join(projectRoot, 'fake-tsc-alias.js');
    stampPath = path.join(projectRoot, 'dist', '.build-stamp');
    tsbuildInfoPath = path.join(projectRoot, 'tsconfig.tsbuildinfo');

    fs.mkdirSync(callerCwd, { recursive: true });
    writeFile(path.join(projectRoot, 'tsconfig.json'), '{}', 1_700_000_000);
    writeFile(
      path.join(projectRoot, 'src', 'scripts', 'alpha.ts'),
      'export const a = 1;\n',
      1_700_000_010,
    );
    writeFile(
      path.join(projectRoot, 'src', 'scripts', 'beta.ts'),
      'export const b = 2;\n',
      1_700_000_010,
    );
    writeFile(
      path.join(projectRoot, 'src', 'scripts', 'alpha.test.ts'),
      'export const t = 3;\n',
      1_700_000_999,
    );
  });

  afterEach(() => {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  function makeRecorder(opts?: {
    emitAlpha?: boolean;
    tscStatus?: number;
    aliasStatus?: number;
    targetStatus?: number;
  }) {
    const calls: RecordedCall[] = [];
    const execScript = (scriptPath: string, args: string[], cwd: string): number => {
      calls.push({ scriptPath, args, cwd });
      if (scriptPath === tscBin) {
        if ((opts?.tscStatus ?? 0) === 0 && (opts?.emitAlpha ?? true)) {
          writeFile(path.join(projectRoot, 'dist', 'scripts', 'alpha.js'), 'export const a = 1;\n');
        }
        return opts?.tscStatus ?? 0;
      }
      if (scriptPath === tscAliasBin) {
        return opts?.aliasStatus ?? 0;
      }
      return opts?.targetStatus ?? 0;
    };
    return { calls, execScript };
  }

  describe('parseCliArgs', () => {
    it('parses --build without an entry', () => {
      expect(mod.parseCliArgs(['--build'])).toEqual({
        buildOnly: true,
        forceBuild: false,
        entry: null,
        scriptArgs: [],
      });
    });

    it('parses --force-build and forwards target flags verbatim', () => {
      expect(mod.parseCliArgs(['--force-build', 'alpha', '--help', '--iterations', '0'])).toEqual({
        buildOnly: false,
        forceBuild: true,
        entry: 'alpha',
        scriptArgs: ['--help', '--iterations', '0'],
      });
    });

    it('stops runner flag parsing at --', () => {
      expect(mod.parseCliArgs(['--', '--weird-entry', '--build'])).toEqual({
        buildOnly: false,
        forceBuild: false,
        entry: '--weird-entry',
        scriptArgs: ['--build'],
      });
    });

    it('throws when entry is missing without --build', () => {
      expect(() => mod.parseCliArgs([])).toThrow(/Missing script entry/);
      expect(() => mod.parseCliArgs(['--force-build'])).toThrow(/Missing script entry/);
    });

    it('throws when an entry is supplied with --build', () => {
      expect(() => mod.parseCliArgs(['--build', 'alpha'])).toThrow(/Unexpected script entry/);
    });
  });

  describe('normalizeScriptEntry & resolveEntryPath', () => {
    it('normalizes bare, prefixed, extensioned, and nested script paths', () => {
      const expected = path.resolve(projectRoot, 'dist', 'scripts', 'alpha.js');
      expect(mod.resolveEntryPath(projectRoot, 'alpha')).toBe(expected);
      expect(mod.resolveEntryPath(projectRoot, 'src/scripts/alpha.ts')).toBe(expected);
      expect(mod.resolveEntryPath(projectRoot, 'dist/scripts/alpha.js')).toBe(expected);
      expect(mod.resolveEntryPath(projectRoot, 'scripts/alpha')).toBe(expected);
      expect(mod.resolveEntryPath(projectRoot, './src\\scripts\\alpha.ts')).toBe(expected);
      expect(mod.resolveEntryPath(projectRoot, 'investigation/foo')).toBe(
        path.resolve(projectRoot, 'dist', 'scripts', 'investigation', 'foo.js'),
      );
    });

    it('rejects traversal, empty strings, and absolute paths', () => {
      expect(() => mod.resolveEntryPath(projectRoot, '../escape')).toThrow(/escapes/);
      expect(() => mod.resolveEntryPath(projectRoot, '')).toThrow(/empty/);
      expect(() =>
        mod.resolveEntryPath(projectRoot, path.resolve(projectRoot, 'alpha.ts')),
      ).toThrow(/relative/);
    });
  });

  describe('freshness & stamp transitions', () => {
    it('ignores *.test.ts files when scanning source state', () => {
      const state = mod.scanSourceState(path.join(projectRoot, 'src'));
      expect(state.fileCount).toBe(2);
      expect(state.newestMtimeMs).toBe(1_700_000_010_000);
    });

    it('rebuilds when stamp is missing and deletes stale tsconfig.tsbuildinfo', () => {
      writeFile(tsbuildInfoPath, '{"stale":true}');
      const { calls, execScript } = makeRecorder();

      const status = mod.runCompiled({
        projectRoot,
        argv: ['alpha', '--flag', '1'],
        cwd: callerCwd,
        tscBin,
        tscAliasBin,
        execScript,
      });

      expect(status).toBe(0);
      expect(fs.existsSync(tsbuildInfoPath)).toBe(false);
      expect(fs.existsSync(stampPath)).toBe(true);
      expect(calls.map((c) => c.scriptPath)).toEqual([
        tscBin,
        tscAliasBin,
        path.resolve(projectRoot, 'dist', 'scripts', 'alpha.js'),
      ]);
      expect(calls[0].cwd).toBe(projectRoot);
      expect(calls[0].args).toContain('--noEmitOnError');
      expect(calls[2].cwd).toBe(callerCwd);
      expect(calls[2].args).toEqual(['--flag', '1']);
    });

    it('skips rebuild when stamp is fresh', () => {
      const initial = makeRecorder();
      expect(
        mod.runCompiled({
          projectRoot,
          argv: ['alpha'],
          cwd: callerCwd,
          tscBin,
          tscAliasBin,
          execScript: initial.execScript,
        }),
      ).toBe(0);

      const second = makeRecorder();
      expect(
        mod.runCompiled({
          projectRoot,
          argv: ['alpha'],
          cwd: callerCwd,
          tscBin,
          tscAliasBin,
          execScript: second.execScript,
        }),
      ).toBe(0);
      expect(second.calls).toHaveLength(1);
      expect(second.calls[0].scriptPath).toBe(
        path.resolve(projectRoot, 'dist', 'scripts', 'alpha.js'),
      );
    });

    it('rebuilds once after editing an unrelated .ts file, then skips on the next run', () => {
      mod.runCompiled({
        projectRoot,
        argv: ['alpha'],
        cwd: callerCwd,
        tscBin,
        tscAliasBin,
        execScript: makeRecorder().execScript,
      });

      writeFile(
        path.join(projectRoot, 'src', 'scripts', 'beta.ts'),
        'export const b = 99;\n',
        1_700_000_020,
      );

      const afterEdit = makeRecorder();
      expect(
        mod.runCompiled({
          projectRoot,
          argv: ['alpha'],
          cwd: callerCwd,
          tscBin,
          tscAliasBin,
          execScript: afterEdit.execScript,
        }),
      ).toBe(0);
      expect(afterEdit.calls.map((c) => c.scriptPath)).toEqual([
        tscBin,
        tscAliasBin,
        path.resolve(projectRoot, 'dist', 'scripts', 'alpha.js'),
      ]);

      const subsequent = makeRecorder();
      expect(
        mod.runCompiled({
          projectRoot,
          argv: ['alpha'],
          cwd: callerCwd,
          tscBin,
          tscAliasBin,
          execScript: subsequent.execScript,
        }),
      ).toBe(0);
      expect(subsequent.calls).toHaveLength(1);
    });

    it('rebuilds when source or tsconfig.json mtime moves backward', () => {
      mod.runCompiled({
        projectRoot,
        argv: ['alpha'],
        cwd: callerCwd,
        tscBin,
        tscAliasBin,
        execScript: makeRecorder().execScript,
      });

      const oldDate = new Date(1_699_999_990 * 1000);
      fs.utimesSync(path.join(projectRoot, 'src', 'scripts', 'alpha.ts'), oldDate, oldDate);
      fs.utimesSync(path.join(projectRoot, 'src', 'scripts', 'beta.ts'), oldDate, oldDate);
      const afterSourceRollback = mod.needsRebuild({
        projectRoot,
        entryPath: path.resolve(projectRoot, 'dist', 'scripts', 'alpha.js'),
        forceBuild: false,
      });
      expect(afterSourceRollback.rebuild).toBe(true);
      expect(afterSourceRollback.reason).toBe('source-modified');

      const restoreDate = new Date(1_700_000_010 * 1000);
      fs.utimesSync(path.join(projectRoot, 'src', 'scripts', 'alpha.ts'), restoreDate, restoreDate);
      fs.utimesSync(path.join(projectRoot, 'src', 'scripts', 'beta.ts'), restoreDate, restoreDate);
      fs.utimesSync(path.join(projectRoot, 'tsconfig.json'), oldDate, oldDate);
      const afterConfigRollback = mod.needsRebuild({
        projectRoot,
        entryPath: path.resolve(projectRoot, 'dist', 'scripts', 'alpha.js'),
        forceBuild: false,
      });
      expect(afterConfigRollback.rebuild).toBe(true);
      expect(afterConfigRollback.reason).toBe('tsconfig-modified');
    });

    it('wipes dist/ and tsconfig.tsbuildinfo when source fileCount decreases', () => {
      mod.runCompiled({
        projectRoot,
        argv: ['alpha'],
        cwd: callerCwd,
        tscBin,
        tscAliasBin,
        execScript: makeRecorder().execScript,
      });
      const zombiePath = path.join(projectRoot, 'dist', 'scripts', 'beta.js');
      writeFile(zombiePath, 'export const zombie = true;\n');
      writeFile(tsbuildInfoPath, '{"old":true}');

      fs.rmSync(path.join(projectRoot, 'src', 'scripts', 'beta.ts'));

      const status = mod.runCompiled({
        projectRoot,
        argv: ['alpha'],
        cwd: callerCwd,
        tscBin,
        tscAliasBin,
        execScript: makeRecorder().execScript,
      });
      expect(status).toBe(0);
      expect(fs.existsSync(zombiePath)).toBe(false);
      expect(fs.existsSync(tsbuildInfoPath)).toBe(false);
    });

    it('rebuilds without wiping unrelated dist/ files when source fileCount increases', () => {
      mod.runCompiled({
        projectRoot,
        argv: ['alpha'],
        cwd: callerCwd,
        tscBin,
        tscAliasBin,
        execScript: makeRecorder().execScript,
      });
      const extraArtifact = path.join(projectRoot, 'dist', 'keep.js');
      writeFile(extraArtifact, 'export const keep = true;\n');

      writeFile(
        path.join(projectRoot, 'src', 'scripts', 'gamma.ts'),
        'export const g = 3;\n',
        1_700_000_010,
      );

      const status = mod.runCompiled({
        projectRoot,
        argv: ['alpha'],
        cwd: callerCwd,
        tscBin,
        tscAliasBin,
        execScript: makeRecorder().execScript,
      });
      expect(status).toBe(0);
      expect(fs.existsSync(extraArtifact)).toBe(true);
    });

    it('deletes tsconfig.tsbuildinfo when stamp JSON is corrupt', () => {
      writeFile(stampPath, '{not valid json');
      writeFile(tsbuildInfoPath, '{"stale":true}');
      const { execScript } = makeRecorder();

      const status = mod.runCompiled({
        projectRoot,
        argv: ['--build'],
        cwd: callerCwd,
        tscBin,
        tscAliasBin,
        execScript,
      });
      expect(status).toBe(0);
      expect(fs.existsSync(tsbuildInfoPath)).toBe(false);
      expect(mod.readBuildStamp(stampPath)?.fileCount).toBe(2);
    });

    it('deletes tsconfig.tsbuildinfo when compiled entry JS is missing', () => {
      mod.runCompiled({
        projectRoot,
        argv: ['alpha'],
        cwd: callerCwd,
        tscBin,
        tscAliasBin,
        execScript: makeRecorder().execScript,
      });
      fs.rmSync(path.join(projectRoot, 'dist', 'scripts', 'alpha.js'));
      writeFile(tsbuildInfoPath, '{"stale":true}');

      const status = mod.runCompiled({
        projectRoot,
        argv: ['alpha'],
        cwd: callerCwd,
        tscBin,
        tscAliasBin,
        execScript: makeRecorder().execScript,
      });
      expect(status).toBe(0);
      expect(fs.existsSync(tsbuildInfoPath)).toBe(false);
      expect(fs.existsSync(path.join(projectRoot, 'dist', 'scripts', 'alpha.js'))).toBe(true);
    });
  });

  describe('error propagation & source maps', () => {
    it('does not write build stamp when tsc or tsc-alias fails', () => {
      const tscFail = makeRecorder({ tscStatus: 2 });
      expect(
        mod.runCompiled({
          projectRoot,
          argv: ['alpha'],
          cwd: callerCwd,
          tscBin,
          tscAliasBin,
          execScript: tscFail.execScript,
        }),
      ).toBe(2);
      expect(fs.existsSync(stampPath)).toBe(false);

      const aliasFail = makeRecorder({ aliasStatus: 3 });
      expect(
        mod.runCompiled({
          projectRoot,
          argv: ['alpha'],
          cwd: callerCwd,
          tscBin,
          tscAliasBin,
          execScript: aliasFail.execScript,
        }),
      ).toBe(3);
      expect(fs.existsSync(stampPath)).toBe(false);
    });

    it('exits 1 when entry JS is still missing after a successful build', () => {
      const { execScript } = makeRecorder({ emitAlpha: false });
      const status = mod.runCompiled({
        projectRoot,
        argv: ['alpha'],
        cwd: callerCwd,
        tscBin,
        tscAliasBin,
        execScript,
      });
      expect(status).toBe(1);
    });

    it('propagates target script exit code verbatim', () => {
      const { execScript } = makeRecorder({ targetStatus: 7 });
      const status = mod.runCompiled({
        projectRoot,
        argv: ['alpha'],
        cwd: callerCwd,
        tscBin,
        tscAliasBin,
        execScript,
      });
      expect(status).toBe(7);
    });

    it('passes --enable-source-maps via the default Node spawn', () => {
      const outFile = path.join(tmpRoot, 'exec-argv.json');
      const alphaJs = path.join(projectRoot, 'dist', 'scripts', 'alpha.js');
      writeFile(
        alphaJs,
        `import fs from 'node:fs';\nfs.writeFileSync(${JSON.stringify(outFile)}, JSON.stringify(process.execArgv));\n`,
      );
      mod.writeBuildStamp(stampPath, {
        fileCount: 2,
        newestSourceMtimeMs: 1_700_000_010_000,
        tsconfigMtimeMs: 1_700_000_000_000,
      });

      const status = mod.runCompiled({
        projectRoot,
        argv: ['alpha'],
        cwd: callerCwd,
      });
      expect(status).toBe(0);
      const execArgv = JSON.parse(fs.readFileSync(outFile, 'utf8')) as string[];
      expect(execArgv).toContain('--enable-source-maps');
    });
  });
});
