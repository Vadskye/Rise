import { expect, it } from 'vitest';
import { textNumber } from './text_number';

it('textNumber', () => {
  expect(textNumber(0)).toBe('zero');
  expect(textNumber(1)).toBe('one');
  expect(textNumber(5)).toBe('five');
  expect(textNumber(10)).toBe('ten');
  expect(() => textNumber(11)).toThrow(/Invalid number/);
  expect(() => textNumber(-1)).toThrow(/Invalid number/);
});
