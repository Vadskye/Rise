import { describe, expect, it } from 'vitest';
import { dedupeTypecheckOutput, parseGitDiffAddedLines } from './verify';

describe('parseGitDiffAddedLines', () => {
  it('extracts single-line additions without explicit count', () => {
    const diff = '@@ -10 +12 @@ function foo() {\n+const x = 1;';
    expect(Array.from(parseGitDiffAddedLines(diff))).toEqual([12]);
  });

  it('extracts multi-line addition ranges', () => {
    const diff = '@@ -5,0 +6,3 @@\n+a\n+b\n+c';
    expect(Array.from(parseGitDiffAddedLines(diff))).toEqual([6, 7, 8]);
  });

  it('ignores pure deletion hunks', () => {
    const diff = '@@ -5,2 +4,0 @@\n-old1\n-old2';
    expect(Array.from(parseGitDiffAddedLines(diff))).toEqual([]);
  });

  it('merges multiple hunks from one diff', () => {
    const diff = [
      'diff --git a/src/a.ts b/src/a.ts',
      '@@ -1 +1,2 @@',
      '+line1',
      '+line2',
      '@@ -20 +21 @@',
      '+line21',
    ].join('\n');
    expect(Array.from(parseGitDiffAddedLines(diff))).toEqual([1, 2, 21]);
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
