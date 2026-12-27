import { describe, expect, it } from 'vitest';
import { updateCheckboxes } from './update_plan_checkbox';

describe('updateCheckboxes', () => {
  it('updates multiple checkboxes in one call', () => {
    const raw = ['- [ ] First task', '- [ ] Second task', '- [ ] Third task'].join('\n');
    const result = updateCheckboxes(raw, ['First', 'Third'], false, 'plan.md');
    expect(result.content).toBe(
      ['- [x] First task', '- [ ] Second task', '- [x] Third task'].join('\n'),
    );
    expect(result.updated.map((u) => u.lineNumber)).toEqual([1, 3]);
  });

  it('unchecks matched lines when uncheck is true', () => {
    const raw = '- [x] Completed task\n- [X] Also completed';
    const result = updateCheckboxes(raw, ['Completed', 'Also'], true, 'plan.md');
    expect(result.content).toBe('- [ ] Completed task\n- [ ] Also completed');
  });

  it('preserves CRLF line endings', () => {
    const raw = '- [ ] First\r\n- [ ] Second';
    const result = updateCheckboxes(raw, ['Second'], false, 'plan.md');
    expect(result.content).toBe('- [ ] First\r\n- [x] Second');
  });

  it('throws without partial update when any substring is missing', () => {
    const raw = '- [ ] First\n- [ ] Second';
    expect(() => updateCheckboxes(raw, ['First', 'Missing'], false, 'plan.md')).toThrow(
      'No checkbox line matched "Missing"',
    );
  });

  it('throws when a substring matches multiple checkboxes', () => {
    const raw = '- [ ] Item alpha\n- [ ] Item beta';
    expect(() => updateCheckboxes(raw, ['Item'], false, 'plan.md')).toThrow(
      'Ambiguous match (2 lines)',
    );
  });

  it('throws when two substrings match the same line', () => {
    const raw = '- [ ] Unique task alpha';
    expect(() => updateCheckboxes(raw, ['Unique', 'alpha'], false, 'plan.md')).toThrow(
      'matched the same line L1',
    );
  });

  it('collects all missing, ambiguous, and duplicate-line errors in one pass', () => {
    const raw = ['- [ ] Unique task alpha', '- [ ] Item one', '- [ ] Item two'].join('\n');
    let errMessage = '';
    try {
      updateCheckboxes(raw, ['Unique', 'alpha', 'Item', 'Missing'], false, 'plan.md');
    } catch (err) {
      errMessage = err instanceof Error ? err.message : String(err);
    }
    expect(errMessage).toContain('matched the same line L1');
    expect(errMessage).toContain('Ambiguous match (2 lines) for "Item"');
    expect(errMessage).toContain('No checkbox line matched "Missing"');
  });

  it('updates every checkbox when options.all is true and preserves CRLF', () => {
    const raw = ['# Plan', '- [ ] First', '- [ ] Second', '- [x] Third'].join('\r\n');
    const checked = updateCheckboxes(raw, [], false, 'plan.md', { all: true });
    expect(checked.content).toBe(
      ['# Plan', '- [x] First', '- [x] Second', '- [x] Third'].join('\r\n'),
    );
    expect(checked.updated.map((u) => u.lineNumber)).toEqual([2, 3, 4]);

    const unchecked = updateCheckboxes(checked.content, [], true, 'plan.md', { all: true });
    expect(unchecked.content).toBe(
      ['# Plan', '- [ ] First', '- [ ] Second', '- [ ] Third'].join('\r\n'),
    );
  });

  it('updates checkboxes under the matching section including nested headings', () => {
    const raw = [
      '# Plan',
      '## Step 1: Setup',
      '- [ ] Top item',
      '### Subtask',
      '- [ ] Nested item',
      '## Step 2: Finish',
      '- [ ] Later item',
    ].join('\n');
    const result = updateCheckboxes(raw, [], false, 'plan.md', { section: 'Step 1' });
    expect(result.content).toBe(
      [
        '# Plan',
        '## Step 1: Setup',
        '- [x] Top item',
        '### Subtask',
        '- [x] Nested item',
        '## Step 2: Finish',
        '- [ ] Later item',
      ].join('\n'),
    );
    expect(result.updated.map((u) => u.lineNumber)).toEqual([3, 5]);
  });

  it('rejects invalid flag combinations and unmatched or empty sections', () => {
    const raw = '## Empty\nJust prose\n## Work\n- [ ] Task';
    expect(() =>
      updateCheckboxes(raw, [], false, 'plan.md', { all: true, section: 'Work' }),
    ).toThrow('mutually exclusive');
    expect(() => updateCheckboxes(raw, ['Task'], false, 'plan.md', { all: true })).toThrow(
      'Cannot combine',
    );
    expect(() => updateCheckboxes(raw, [], false, 'plan.md', { section: 'Missing' })).toThrow(
      'No heading matched "Missing"',
    );
    expect(() => updateCheckboxes(raw, [], false, 'plan.md', { section: 'Empty' })).toThrow(
      'No checkbox lines found in section "Empty"',
    );
  });
});
