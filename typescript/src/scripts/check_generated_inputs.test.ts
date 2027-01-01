import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { findGeneratedInputs, validateGeneratedInputs } from './check_generated_inputs';

const tempDirs: string[] = [];

function makeTempBook(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rise-check-gen-'));
  tempDirs.push(dir);
  for (const [relPath, content] of Object.entries(files)) {
    const full = path.join(dir, relPath);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, 'utf8');
  }
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('check_generated_inputs', () => {
  describe('findGeneratedInputs', () => {
    it('extracts active generated inputs and ignores commented-out lines', () => {
      const content = [
        '\\input{generated/present.tex}',
        '\\include{generated/no_ext}',
        '% \\input{generated/commented_out.tex}',
        'Text before % \\input{generated/inline_comment.tex}',
        '\\input{chapters/intro.tex}',
      ].join('\n');

      expect(findGeneratedInputs(content)).toEqual(['generated/present.tex', 'generated/no_ext']);
    });
  });

  describe('validateGeneratedInputs', () => {
    it('reports missing and 0-byte generated files while passing present ones and ignoring comments', () => {
      const bookDir = makeTempBook({
        'Book.tex': [
          '\\input{chapters/ch1.tex}',
          '% \\input{generated/commented_missing.tex}',
        ].join('\n'),
        'chapters/ch1.tex': [
          '\\input{generated/ok.tex}',
          '\\input{generated/empty.tex}',
          '\\input{generated/missing.tex}',
        ].join('\n'),
        'generated/ok.tex': 'Some generated LaTeX content\n',
        'generated/empty.tex': '',
      });

      const issues = validateGeneratedInputs(bookDir, 'Book.tex');
      expect(
        issues.map((i) => ({
          sourceFile: i.sourceFile,
          inputTarget: i.inputTarget,
          reason: i.reason,
        })),
      ).toEqual([
        { sourceFile: 'chapters/ch1.tex', inputTarget: 'generated/empty.tex', reason: 'empty' },
        { sourceFile: 'chapters/ch1.tex', inputTarget: 'generated/missing.tex', reason: 'missing' },
      ]);
    });

    it('returns no issues when all referenced generated inputs exist and are non-empty', () => {
      const bookDir = makeTempBook({
        'Book.tex': '\\input{generated/ok}',
        'generated/ok.tex': 'non-empty',
      });

      expect(validateGeneratedInputs(bookDir, 'Book.tex')).toEqual([]);
    });
  });
});
