import { describe, expect, it } from 'vitest';
import { normalize, tokenize, firstDiffIndex, contextWindow } from './verify_latex_parity';

describe('normalize', () => {
  it('should collapse multiple spaces', () => {
    expect(normalize('Hello   World')).toBe('Hello World');
  });

  it('should strip LaTeX comments', () => {
    expect(normalize('Hello % comment\nWorld')).toBe('Hello World');
  });

  it('should normalize ft.\\ to ft.', () => {
    expect(normalize('30 ft.\\ and more')).toBe('30 ft. and more');
  });

  it('should trim whitespace', () => {
    expect(normalize('  Hello World  ')).toBe('Hello World');
  });
});

describe('tokenize', () => {
  it('should split by space', () => {
    expect(tokenize('Hello World')).toEqual(['Hello', 'World']);
  });

  it('should filter out empty strings', () => {
    expect(tokenize('Hello  World')).toEqual(['Hello', 'World']);
  });
});

describe('firstDiffIndex', () => {
  it('should return -1 for identical arrays', () => {
    expect(firstDiffIndex(['A', 'B'], ['A', 'B'])).toBe(-1);
  });

  it('should return the first mismatch index', () => {
    expect(firstDiffIndex(['A', 'B', 'C'], ['A', 'X', 'C'])).toBe(1);
  });

  it('should return length of shorter array if one is prefix of other', () => {
    expect(firstDiffIndex(['A', 'B'], ['A', 'B', 'C'])).toBe(2);
  });
});

describe('contextWindow', () => {
  const tokens = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10'];

  it('should show tokens around index with markers', () => {
    const result = contextWindow(tokens, 5, 2);
    expect(result).toBe('3 4 >>>5<<< 6 7');
  });

  it('should handle start of array', () => {
    const result = contextWindow(tokens, 1, 2);
    expect(result).toBe('0 >>>1<<< 2 3');
  });

  it('should handle end of array', () => {
    const result = contextWindow(tokens, 9, 2);
    expect(result).toBe('7 8 >>>9<<< 10');
  });
});
