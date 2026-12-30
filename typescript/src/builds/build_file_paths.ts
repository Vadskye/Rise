import * as fs from 'node:fs';
import * as path from 'node:path';

export const DEFAULT_BUILDS_DIR = path.resolve(__dirname, '../../data/builds');

export interface ResolveBuildPathOptions {
  readonly baseDirs?: readonly string[];
  readonly appendJsonExt?: boolean; // default true
}

export function resolveBuildFilePath(buildArg: string, options?: ResolveBuildPathOptions): string {
  const appendJsonExt = options?.appendJsonExt ?? true;
  const withExt = appendJsonExt && !buildArg.endsWith('.json') ? `${buildArg}.json` : buildArg;
  const baseDirs = options?.baseDirs ?? [DEFAULT_BUILDS_DIR];
  const candidates = path.isAbsolute(withExt)
    ? [withExt]
    : [...baseDirs.map((dir) => path.resolve(dir, withExt)), path.resolve(withExt)];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(`Build file not found for "${buildArg}". Tried: ${candidates.join(', ')}`);
}

export function listBuildGroupFiles(
  buildGroup: string,
  buildsDir: string = DEFAULT_BUILDS_DIR,
): string[] {
  const groupDir = path.join(buildsDir, buildGroup);
  return fs
    .readdirSync(groupDir)
    .filter((file) => file.endsWith('.json'))
    .sort()
    .map((file) => `${buildGroup}/${file}`);
}

export function readRawBuildJson(filePath: string): unknown {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}
