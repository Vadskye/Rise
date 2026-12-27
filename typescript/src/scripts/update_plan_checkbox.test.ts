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
});
