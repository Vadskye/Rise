// ESM bootstrapper: runs directly via Node before dist/ exists.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_PROJECT_ROOT = path.resolve(__dirname, '..');

const USAGE =
  'Usage: node scripts/run_compiled.mjs [--build] [--force-build] [--] <script-entry> [args...]';

/**
 * @typedef {object} SourceState
 * @property {number} fileCount
 * @property {number} newestMtimeMs
 */

/**
 * @typedef {object} BuildStamp
 * @property {number} fileCount
 * @property {number} newestSourceMtimeMs
 * @property {number} tsconfigMtimeMs
 */

/**
 * @typedef {object} ParsedCliArgs
 * @property {boolean} buildOnly
 * @property {boolean} forceBuild
 * @property {string | null} entry
 * @property {string[]} scriptArgs
 */

/**
 * @typedef {object} RunCompiledOptions
 * @property {string} projectRoot
 * @property {string[]} argv
 * @property {string} [cwd]
 * @property {string} [tscBin]
 * @property {string} [tscAliasBin]
 * @property {string} [nodeExecPath]
 * @property {(scriptPath: string, args: string[], cwd: string) => number} [execScript]
 */

/**
 * Normalize a script entry specifier into a relative path without extension under scripts/.
 * @param {string} rawEntry
 * @returns {string}
 */
export function normalizeScriptEntry(rawEntry) {
  if (typeof rawEntry !== 'string' || rawEntry.includes('\0')) {
    throw new Error(`Invalid script entry: ${String(rawEntry)}`);
  }

  let normalized = rawEntry.trim().replaceAll('\\', '/');
  if (normalized.length === 0) {
    throw new Error('Script entry cannot be empty.');
  }

  if (path.isAbsolute(rawEntry) || normalized.startsWith('/') || /^[a-zA-Z]:\//.test(normalized)) {
    throw new Error(`Script entry must be relative: ${rawEntry}`);
  }

  normalized = normalized.replace(/^(?:\.\/)+/, '');

  for (const prefix of ['src/scripts/', 'dist/scripts/', 'scripts/']) {
    if (normalized.startsWith(prefix)) {
      normalized = normalized.slice(prefix.length);
      break;
    }
  }

  if (normalized.endsWith('.ts')) {
    normalized = normalized.slice(0, -3);
  } else if (normalized.endsWith('.js')) {
    normalized = normalized.slice(0, -3);
  }

  if (normalized.length === 0) {
    throw new Error(`Invalid script entry: ${rawEntry}`);
  }

  return normalized;
}

/**
 * Resolve a script entry specifier to its compiled JS path inside dist/scripts/.
 * @param {string} projectRoot
 * @param {string} rawEntry
 * @returns {string}
 */
export function resolveEntryPath(projectRoot, rawEntry) {
  const normalized = normalizeScriptEntry(rawEntry);
  const scriptsOutDir = path.resolve(projectRoot, 'dist', 'scripts');
  const resolved = path.resolve(scriptsOutDir, `${normalized}.js`);
  const rel = path.relative(scriptsOutDir, resolved);

  if (rel.length === 0 || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Script entry escapes dist/scripts/: ${rawEntry}`);
  }

  return resolved;
}

/**
 * Recursively count non-test TypeScript source files and find their newest mtime.
 * @param {string} srcDir
 * @returns {SourceState}
 */
export function scanSourceState(srcDir) {
  if (!fs.existsSync(srcDir)) {
    return { fileCount: 0, newestMtimeMs: 0 };
  }

  let fileCount = 0;
  let newestMtimeMs = 0;

  /**
   * @param {string} dir
   */
  function walk(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) {
        fileCount += 1;
        const mtimeMs = fs.statSync(fullPath).mtimeMs;
        if (mtimeMs > newestMtimeMs) {
          newestMtimeMs = mtimeMs;
        }
      }
    }
  }

  walk(srcDir);
  return { fileCount, newestMtimeMs };
}

/**
 * Read and validate the build stamp JSON file, returning null if missing or corrupt.
 * @param {string} stampPath
 * @returns {BuildStamp | null}
 */
export function readBuildStamp(stampPath) {
  if (!fs.existsSync(stampPath)) {
    return null;
  }

  try {
    const raw = JSON.parse(fs.readFileSync(stampPath, 'utf8'));
    if (typeof raw !== 'object' || raw === null) {
      return null;
    }
    if (
      typeof raw.fileCount !== 'number' ||
      !Number.isFinite(raw.fileCount) ||
      typeof raw.newestSourceMtimeMs !== 'number' ||
      !Number.isFinite(raw.newestSourceMtimeMs) ||
      typeof raw.tsconfigMtimeMs !== 'number' ||
      !Number.isFinite(raw.tsconfigMtimeMs)
    ) {
      return null;
    }
    return {
      fileCount: raw.fileCount,
      newestSourceMtimeMs: raw.newestSourceMtimeMs,
      tsconfigMtimeMs: raw.tsconfigMtimeMs,
    };
  } catch {
    return null;
  }
}

/**
 * Atomically write the build stamp JSON using a PID-unique temp file.
 * @param {string} stampPath
 * @param {BuildStamp} stamp
 * @returns {void}
 */
export function writeBuildStamp(stampPath, stamp) {
  fs.mkdirSync(path.dirname(stampPath), { recursive: true });
  const tmpPath = `${stampPath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(stamp, null, 2)}\n`, 'utf8');
  fs.renameSync(tmpPath, stampPath);
}

/**
 * Determine whether dist/ needs to be rebuilt and snapshot the pre-build stamp.
 * @param {{ projectRoot: string, entryPath: string | null, forceBuild: boolean }} params
 * @returns {{ rebuild: boolean, reason: string, nextStamp: BuildStamp }}
 */
export function needsRebuild({ projectRoot, entryPath, forceBuild }) {
  const srcDir = path.join(projectRoot, 'src');
  const tsconfigPath = path.join(projectRoot, 'tsconfig.json');
  const stampPath = path.join(projectRoot, 'dist', '.build-stamp');

  // Snapshot before tsc runs so edits saved mid-compile trigger a follow-up rebuild.
  const scan = scanSourceState(srcDir);
  const tsconfigMtimeMs = fs.existsSync(tsconfigPath) ? fs.statSync(tsconfigPath).mtimeMs : 0;
  /** @type {BuildStamp} */
  const nextStamp = {
    fileCount: scan.fileCount,
    newestSourceMtimeMs: scan.newestMtimeMs,
    tsconfigMtimeMs,
  };

  if (forceBuild) {
    return { rebuild: true, reason: 'force-build', nextStamp };
  }

  const stamp = readBuildStamp(stampPath);
  if (stamp === null) {
    return { rebuild: true, reason: 'missing-or-corrupt-stamp', nextStamp };
  }

  if (entryPath !== null && !fs.existsSync(entryPath)) {
    return { rebuild: true, reason: 'missing-entry', nextStamp };
  }

  if (scan.fileCount < stamp.fileCount) {
    return { rebuild: true, reason: 'source-file-count-decreased', nextStamp };
  }

  if (scan.fileCount !== stamp.fileCount) {
    return { rebuild: true, reason: 'source-file-count-increased', nextStamp };
  }

  if (scan.newestMtimeMs !== stamp.newestSourceMtimeMs) {
    return { rebuild: true, reason: 'source-modified', nextStamp };
  }

  if (tsconfigMtimeMs !== stamp.tsconfigMtimeMs) {
    return { rebuild: true, reason: 'tsconfig-modified', nextStamp };
  }

  return { rebuild: false, reason: 'fresh', nextStamp };
}

/**
 * Parse leading runner flags and forward all remaining arguments verbatim to the target script.
 * @param {string[]} argv
 * @returns {ParsedCliArgs}
 */
export function parseCliArgs(argv) {
  let buildOnly = false;
  let forceBuild = false;
  let entry = null;
  let scriptArgs = [];
  let stopFlags = false;

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!stopFlags && token === '--build') {
      buildOnly = true;
      continue;
    }
    if (!stopFlags && token === '--force-build') {
      forceBuild = true;
      continue;
    }
    // Stop runner flag parsing so flags after -- pass through as entry/target args.
    if (!stopFlags && token === '--') {
      stopFlags = true;
      continue;
    }
    if (!stopFlags && token.startsWith('-')) {
      throw new Error(`Unknown runner flag: ${token}\n${USAGE}`);
    }
    entry = token;
    scriptArgs = argv.slice(i + 1);
    break;
  }

  if (!buildOnly && entry === null) {
    throw new Error(`Missing script entry.\n${USAGE}`);
  }
  if (buildOnly && entry !== null) {
    throw new Error(`Unexpected script entry "${entry}" with --build.\n${USAGE}`);
  }

  return { buildOnly, forceBuild, entry, scriptArgs };
}

/**
 * Spawn a Node script synchronously and return its exit code.
 * @param {string} nodeExecPath
 * @param {string} scriptPath
 * @param {string[]} args
 * @param {string} cwd
 * @param {string[]} [nodeArgs]
 * @returns {number}
 */
function spawnNodeScript(nodeExecPath, scriptPath, args, cwd, nodeArgs = []) {
  const result = spawnSync(nodeExecPath, [...nodeArgs, scriptPath, ...args], {
    cwd,
    stdio: 'inherit',
  });
  if (result.error) {
    console.error(result.error);
    return 1;
  }
  return result.status ?? 1;
}

/**
 * Rebuild dist/ if stale and execute the requested compiled script (unless --build).
 * @param {RunCompiledOptions} options
 * @returns {number}
 */
export function runCompiled(options) {
  const {
    projectRoot,
    argv,
    cwd = process.cwd(),
    tscBin = path.join(projectRoot, 'node_modules', 'typescript', 'bin', 'tsc'),
    tscAliasBin = path.join(projectRoot, 'node_modules', 'tsc-alias', 'dist', 'bin', 'index.js'),
    nodeExecPath = process.execPath,
    execScript,
  } = options;

  /** @type {ParsedCliArgs} */
  let parsed;
  /** @type {string | null} */
  let entryPath = null;
  try {
    parsed = parseCliArgs(argv);
    if (parsed.entry !== null) {
      entryPath = resolveEntryPath(projectRoot, parsed.entry);
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 2;
  }

  const runTool =
    execScript ?? ((script, args, runCwd) => spawnNodeScript(nodeExecPath, script, args, runCwd));
  // Enable source maps on target scripts so stack traces map back to src/**/*.ts; keep caller cwd.
  const runTarget =
    execScript ??
    ((script, args, runCwd) =>
      spawnNodeScript(nodeExecPath, script, args, runCwd, ['--enable-source-maps']));

  const distDir = path.join(projectRoot, 'dist');
  const stampPath = path.join(distDir, '.build-stamp');
  const tsbuildInfoPath = path.join(projectRoot, 'tsconfig.tsbuildinfo');

  const { rebuild, reason, nextStamp } = needsRebuild({
    projectRoot,
    entryPath,
    forceBuild: parsed.forceBuild,
  });

  if (rebuild) {
    // tsc --incremental does not prune deleted outputs, so wipe dist/ when source count drops.
    if (reason === 'source-file-count-decreased') {
      fs.rmSync(distDir, { recursive: true, force: true });
      fs.rmSync(tsbuildInfoPath, { force: true });
    } else if (
      reason === 'force-build' ||
      reason === 'missing-or-corrupt-stamp' ||
      reason === 'missing-entry'
    ) {
      // Remove stale tsbuildinfo so tsc --incremental does not skip re-emitting missing outputs.
      fs.rmSync(tsbuildInfoPath, { force: true });
    }

    // Use --noEmitOnError so failed compiles never poison dist/, then rewrite @src/ paths with tsc-alias.
    const tscStatus = runTool(
      tscBin,
      [
        '-p',
        'tsconfig.json',
        '--incremental',
        '--tsBuildInfoFile',
        'tsconfig.tsbuildinfo',
        '--noEmitOnError',
      ],
      projectRoot,
    );
    if (tscStatus !== 0) {
      return tscStatus;
    }

    const aliasStatus = runTool(tscAliasBin, ['-p', 'tsconfig.json'], projectRoot);
    if (aliasStatus !== 0) {
      return aliasStatus;
    }

    writeBuildStamp(stampPath, nextStamp);
  }

  if (parsed.buildOnly || entryPath === null) {
    return 0;
  }

  if (!fs.existsSync(entryPath)) {
    console.error(`Compiled script not found: ${entryPath}`);
    return 1;
  }

  return runTarget(entryPath, parsed.scriptArgs, cwd);
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  process.exitCode = runCompiled({
    projectRoot: DEFAULT_PROJECT_ROOT,
    argv: process.argv.slice(2),
  });
}
