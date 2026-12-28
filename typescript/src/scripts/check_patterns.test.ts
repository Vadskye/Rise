import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  compilePatternTemplate,
  type PatternDef,
  type PatternSlot,
} from '@src/compiler/pattern_dsl';
import { checkLoadedPatternGroups, loadPatternGroupsFromDir } from '@src/scripts/check_patterns';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rise-check-patterns-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('checkLoadedPatternGroups', () => {
  it('returns ok with 0 issues for a clean registry', () => {
    const result = checkLoadedPatternGroups([
      {
        file: 'alpha.ts',
        patterns: [
          {
            id: 'deal_damage',
            slots: [
              { kind: 'literal', text: 'deal' },
              { kind: 'int', capture: 'amount' },
            ],
          },
        ],
      },
      {
        file: 'beta.ts',
        patterns: [
          {
            id: 'gain_bonus',
            slots: [
              { kind: 'literal', text: 'gain' },
              { kind: 'int', capture: 'bonus' },
            ],
          },
        ],
      },
    ]);

    expect(result.ok).toBe(true);
    expect(result.moduleCount).toBe(2);
    expect(result.patternCount).toBe(2);
    expect(result.loadErrors).toEqual([]);
    expect(result.issues).toEqual([]);
  });

  it('reports duplicate IDs with attribution for each involved definition', () => {
    const result = checkLoadedPatternGroups([
      {
        file: 'a.ts',
        patterns: [
          {
            id: 'dup_id',
            priorityGroup: 'grp_a',
            priority: 1,
            slots: [{ kind: 'literal', text: 'strike' }],
          },
        ],
      },
      {
        file: 'b.ts',
        patterns: [
          {
            id: 'dup_id',
            priorityGroup: 'grp_b',
            priority: 2,
            slots: [{ kind: 'literal', text: 'bash' }],
          },
        ],
      },
    ]);

    expect(result.ok).toBe(false);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0].kind).toBe('duplicate_id');
    expect(result.issues[0].message).toBe('Duplicate pattern id "dup_id".');
    expect(result.issues[0].patterns).toEqual([
      { id: 'dup_id', file: 'a.ts', priorityGroup: 'grp_a', priority: 1 },
      { id: 'dup_id', file: 'b.ts', priorityGroup: 'grp_b', priority: 2 },
    ]);
  });

  it('reports invalid_slot for a malformed PatternSlot', () => {
    const badSlot: PatternSlot = {
      kind: 'optional',
      slots: [{ kind: 'literal', text: 'extra' }],
    };
    const badDef: PatternDef<unknown> = {
      id: 'missing_flag',
      slots: [{ kind: 'literal', text: 'hit' }, badSlot],
    };

    const result = checkLoadedPatternGroups([{ file: 'bad_slot.ts', patterns: [badDef] }]);

    expect(result.ok).toBe(false);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0].kind).toBe('invalid_slot');
    expect(result.issues[0].message).toMatch(/missing_flag/);
    expect(result.issues[0].patterns).toEqual([{ id: 'missing_flag', file: 'bad_slot.ts' }]);
  });

  it('reports literal-prefix collision with file, priorityGroup, and priority attribution', () => {
    const result = checkLoadedPatternGroups([
      {
        file: 'short.ts',
        patterns: [
          {
            id: 'apply_prone',
            priorityGroup: 'prone_group',
            priority: 1,
            slots: [
              { kind: 'literal', text: 'apply' },
              { kind: 'literal', text: 'prone' },
            ],
          },
        ],
      },
      {
        file: 'long.ts',
        patterns: [
          {
            id: 'apply_prone_briefly',
            priorityGroup: 'other_group',
            priority: 5,
            slots: [
              { kind: 'literal', text: 'apply' },
              { kind: 'literal', text: 'prone' },
              { kind: 'literal', text: 'briefly' },
            ],
          },
        ],
      },
    ]);

    expect(result.ok).toBe(false);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0].kind).toBe('literal_prefix_collision');
    expect(result.issues[0].patterns).toEqual([
      { id: 'apply_prone', file: 'short.ts', priorityGroup: 'prone_group', priority: 1 },
      { id: 'apply_prone_briefly', file: 'long.ts', priorityGroup: 'other_group', priority: 5 },
    ]);
  });

  it('allows overlapping templates when sharing priorityGroup with distinct priorities', () => {
    const result = checkLoadedPatternGroups([
      {
        file: 'base.ts',
        patterns: [
          {
            id: 'apply_prone',
            priorityGroup: 'prone_group',
            priority: 1,
            slots: [
              { kind: 'literal', text: 'apply' },
              { kind: 'literal', text: 'prone' },
            ],
          },
        ],
      },
      {
        file: 'specific.ts',
        patterns: [
          {
            id: 'apply_prone_briefly',
            priorityGroup: 'prone_group',
            priority: 2,
            slots: [
              { kind: 'literal', text: 'apply' },
              { kind: 'literal', text: 'prone' },
              { kind: 'literal', text: 'briefly' },
            ],
          },
        ],
      },
    ]);

    expect(result.ok).toBe(true);
    expect(result.issues).toEqual([]);
  });
});

describe('loadPatternGroupsFromDir', () => {
  it('captures load-time compilePatternTemplate errors per file and continues scanning', async () => {
    const dir = createTempDir();
    const patternDslUrl = pathToFileURL(
      path.resolve(__dirname, '..', 'compiler', 'pattern_dsl.ts'),
    ).toString();

    // Ensure compilePatternTemplate throws the expected error for sanity.
    expect(() => compilePatternTemplate('broken_tpl', '[missing_flag literal]', {})).toThrow();

    fs.writeFileSync(
      path.join(dir, '01_broken.ts'),
      [
        `import { compilePatternTemplate } from ${JSON.stringify(patternDslUrl)};`,
        `export const BROKEN_PATTERNS = [`,
        `  { id: 'broken_tpl', slots: compilePatternTemplate('broken_tpl', '[missing_flag literal]', {}) },`,
        `];`,
      ].join('\n'),
      'utf8',
    );
    fs.writeFileSync(path.join(dir, '02_shared.ts'), `export const HELPER_VALUE = 42;\n`, 'utf8');
    fs.writeFileSync(
      path.join(dir, '03_valid.ts'),
      [
        `export const VALID_PATTERNS = [`,
        `  { id: 'valid_one', slots: [{ kind: 'literal', text: 'hello' }] },`,
        `];`,
      ].join('\n'),
      'utf8',
    );
    fs.writeFileSync(
      path.join(dir, '04_ignored.test.ts'),
      `throw new Error('test file must be ignored');\n`,
      'utf8',
    );

    const { groups, loadErrors } = await loadPatternGroupsFromDir(dir);
    const result = checkLoadedPatternGroups(groups, loadErrors);

    expect(loadErrors).toHaveLength(1);
    expect(loadErrors[0].file).toBe('01_broken.ts');
    expect(loadErrors[0].message).toMatch(/broken_tpl/);
    expect(groups.map((g) => g.file)).toEqual(['03_valid.ts']);
    expect(result.ok).toBe(false);
    expect(result.moduleCount).toBe(1);
    expect(result.patternCount).toBe(1);
    expect(result.issues).toEqual([]);
  });
});
