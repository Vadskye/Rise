import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const srcDir = path.join(projectRoot, 'src');
const tsconfigPath = path.join(projectRoot, 'tsconfig.json');
const entryPath = path.join(projectRoot, 'dist', 'scripts', 'run_benchmark_combats.js');

function getNewestSourceMtimeMs(dir) {
  let newest = 0;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const subNewest = getNewestSourceMtimeMs(fullPath);
      if (subNewest > newest) {
        newest = subNewest;
      }
    } else if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) {
      const mtimeMs = fs.statSync(fullPath).mtimeMs;
      if (mtimeMs > newest) {
        newest = mtimeMs;
      }
    }
  }
  return newest;
}

function needsRebuild() {
  if (!fs.existsSync(entryPath)) {
    return true;
  }
  const entryMtimeMs = fs.statSync(entryPath).mtimeMs;
  const tsconfigMtimeMs = fs.statSync(tsconfigPath).mtimeMs;
  if (tsconfigMtimeMs > entryMtimeMs) {
    return true;
  }
  return getNewestSourceMtimeMs(srcDir) > entryMtimeMs;
}

function runNodeScript(scriptPath, args) {
  const result = spawnSync(process.execPath, [scriptPath, ...args], {
    cwd: projectRoot,
    stdio: 'inherit',
  });
  if (result.error) {
    console.error(result.error);
    process.exit(1);
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

const tsbuildInfoPath = path.join(projectRoot, 'tsconfig.tsbuildinfo');

if (needsRebuild()) {
  if (!fs.existsSync(entryPath) && fs.existsSync(tsbuildInfoPath)) {
    fs.rmSync(tsbuildInfoPath, { force: true });
  }
  const tscBin = path.join(projectRoot, 'node_modules', 'typescript', 'bin', 'tsc');
  const tscAliasBin = path.join(projectRoot, 'node_modules', 'tsc-alias', 'dist', 'bin', 'index.js');
  runNodeScript(tscBin, ['-p', 'tsconfig.json', '--incremental', '--tsBuildInfoFile', 'tsconfig.tsbuildinfo']);
  runNodeScript(tscAliasBin, ['-p', 'tsconfig.json']);
}

runNodeScript(entryPath, process.argv.slice(2));
