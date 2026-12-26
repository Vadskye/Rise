import { expect, it } from 'vitest';
import { joinStringList } from './join_string_list';

it('joinStringList', () => {
  expect(joinStringList([])).toBe('');
  expect(joinStringList(['one'])).toBe('one');
  expect(joinStringList(['one', 'two'])).toBe('one and two');
  expect(joinStringList(['one', 'two', 'three'])).toBe('one, two, and three');
  expect(joinStringList(['one', 'two'], 'or')).toBe('one or two');
  expect(joinStringList(['one', 'two', 'three'], 'or')).toBe('one, two, or three');
});
