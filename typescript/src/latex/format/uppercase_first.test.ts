import { describe, expect, it } from 'vitest';
import { uppercaseFirst } from './uppercase_first';

describe('uppercaseFirst', () => {
  it('should return an empty string for an empty input', () => {
    expect(uppercaseFirst('')).toBe('');
  });

  it('should return the same string if it starts with an uppercase letter', () => {
    expect(uppercaseFirst('Hello')).toBe('Hello');
  });

  it('should handle single character strings', () => {
    expect(uppercaseFirst('a')).toBe('A');
  });

  it('should uppercase only the first word', () => {
    expect(uppercaseFirst('hello world')).toBe('Hello world');
  });

  it('should ignore preceding whitespace', () => {
    expect(uppercaseFirst('    hello world')).toBe('    Hello world');
  });

  it('should ignore preceding special characters', () => {
    expect(uppercaseFirst('"hello world"')).toBe('"Hello world"');
  });
});
