import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const COMPILER_DIR = path.resolve(__dirname);
const SKILL_MD_PATH = path.resolve(__dirname, '../../../.agent/skills/rules-compiler/SKILL.md');
const MODULE_MAP_PATH = path.resolve(
  __dirname,
  '../../../.agent/skills/rules-compiler/MODULE_MAP.md',
);

function collectNonTestCompilerFiles(dir: string, baseDir: string = dir): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectNonTestCompilerFiles(fullPath, baseDir));
    } else if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) {
      results.push(path.relative(baseDir, fullPath).replace(/\\/g, '/'));
    }
  }
  return results.sort();
}

function parseSkillMapPaths(markdown: string): string[] {
  const sectionMatch = markdown.match(/### Module Map[^\n]*\n([\s\S]*?)(?=\n### |\n## |$)/);
  if (!sectionMatch) {
    throw new Error('Could not find "### Module Map" section in rules-compiler/MODULE_MAP.md');
  }
  const paths: string[] = [];
  for (const line of sectionMatch[1].split('\n')) {
    const rowMatch = line.match(/^\|\s*`([^`]+\.ts)`\s*\|/);
    if (rowMatch) {
      paths.push(rowMatch[1].replace(/\\/g, '/'));
    }
  }
  return paths.sort();
}

describe('rules-compiler MODULE_MAP.md module map parity', () => {
  it('matches all non-test .ts files under src/compiler/ 1:1', () => {
    const actualFiles = collectNonTestCompilerFiles(COMPILER_DIR);
    const documentedFiles = parseSkillMapPaths(fs.readFileSync(MODULE_MAP_PATH, 'utf8'));

    expect(actualFiles).toHaveLength(67);
    expect(documentedFiles).toEqual(actualFiles);
  });

  it('keeps SKILL.md linking to MODULE_MAP.md within the 6,500-byte budget', () => {
    const skillContent = fs.readFileSync(SKILL_MD_PATH, 'utf8');

    expect(skillContent).toContain('MODULE_MAP.md');
    expect(Buffer.byteLength(skillContent, 'utf8')).toBeLessThanOrEqual(6500);
  });
});
