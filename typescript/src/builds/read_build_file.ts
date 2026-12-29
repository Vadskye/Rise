import type { CharacterBuildSpec } from '@src/builds/build_spec_types';
import * as fs from 'fs';
import * as path from 'path';

export interface BuildFileEntry {
  filePath: string;
  spec: CharacterBuildSpec;
}

export const DEFAULT_BUILDS_DIR = path.resolve(__dirname, '../../data/builds');

// buildPath should include the parent folder and .json extension, but not the full DEFAULT_BUILDS_DIR path.
// For example, `buildPath: 'outliers/dual_strike_stacker.json'` would be expected.
export function readBuildFile(buildPath: string): BuildFileEntry {
  const filePath = path.join(DEFAULT_BUILDS_DIR, buildPath);
  const spec = JSON.parse(fs.readFileSync(filePath, 'utf8')) as CharacterBuildSpec;
  // TODO: add validation to make sure that the parsed json actually looks like a CharacterBuildSpec
  return { filePath, spec };
}
