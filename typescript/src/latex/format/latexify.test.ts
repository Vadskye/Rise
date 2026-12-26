import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { latexify } from './latexify';

let warnSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('text replacement', () => {
  it('should replace " + " with " add "', () => {
    expect(latexify('1 + 2')).toBe('1 \\add 2');
    expect(warnSpy.mock.calls).toStrictEqual([]);
  });

  it('should replace "+" followed by a digit with "plus" and the digit', () => {
    expect(latexify('+1')).toBe('\\plus1');
    expect(latexify('word+2')).toBe('word\\plus2');
    expect(warnSpy.mock.calls).toStrictEqual([]);
  });

  it('should replace " - " followed by a digit with " sub " and the digit', () => {
    expect(latexify('3 - 4')).toBe('3 \\sub 4');
    expect(warnSpy.mock.calls).toStrictEqual([]);
  });

  it('should replace " -" followed by a digit with "minus" and the digit', () => {
    expect(latexify(' -5')).toBe(' \\minus5');
    expect(latexify('word -6')).toBe('word \\minus6');
    expect(warnSpy.mock.calls).toStrictEqual([]);
  });

  it('should handle multiple replacements', () => {
    expect(latexify('1 + 2 - 3 +4 -5')).toBe('1 \\add 2 \\sub 3 \\plus4 \\minus5');
    expect(warnSpy.mock.calls).toStrictEqual([]);
  });

  it('should not modify text without special patterns', () => {
    expect(latexify('hello world')).toBe('hello world');
    expect(warnSpy.mock.calls).toStrictEqual([]);
  });
});

describe('warnings', () => {
  it('should warn for "<" character', () => {
    latexify('a < b');
    expect(warnSpy.mock.calls).toStrictEqual([["Problem latexifying text: contains '<' (a < b)"]]);
  });

  it('should warn for ">" character not followed by "{"', () => {
    latexify('a > b');
    expect(warnSpy.mock.calls).toStrictEqual([["Problem latexifying text: contains '>' (a > b)"]]);
  });

  it('should not warn for ">" character followed by "{"', () => {
    latexify('a >{b}');
    expect(warnSpy.mock.calls).toStrictEqual([]);
  });

  it('should warn for unprefixed pcref', () => {
    latexify('See pcref{test}');
    expect(warnSpy.mock.calls).toStrictEqual([
      ['Problem latexifying text: contains unprefixed pcref (See pcref{test})'],
    ]);
  });

  it('should warn for unprefixed trait', () => {
    latexify('See trait{test}');
    expect(warnSpy.mock.calls).toStrictEqual([
      ['Problem latexifying text: contains unprefixed trait (See trait{test})'],
    ]);
  });

  it('should warn for unprefixed glossterm', () => {
    latexify('See glossterm{test}');
    expect(warnSpy.mock.calls).toStrictEqual([
      ['Problem latexifying text: contains unprefixed glossterm (See glossterm{test})'],
    ]);
  });

  it('should warn for actual tab character', () => {
    latexify('test\ttext');
    expect(warnSpy.mock.calls).toStrictEqual([
      ['Problem latexifying text: contains actual tab character (test\ttext)'],
    ]);
  });

  it('should warn for unprefixed add', () => {
    latexify('gain a plus1 bonus');
    expect(warnSpy.mock.calls).toStrictEqual([
      ['Problem latexifying text: contains unprefixed add (gain a plus1 bonus)'],
    ]);
  });

  it('should warn for unprefixed minus', () => {
    latexify('takes a minus1 penalty');
    expect(warnSpy.mock.calls).toStrictEqual([
      ['Problem latexifying text: contains unprefixed minus (takes a minus1 penalty)'],
    ]);
  });

  it('should warn for unprefixed damagerank', () => {
    latexify('deals damagerankone damage');
    expect(warnSpy.mock.calls).toStrictEqual([
      ['Problem latexifying text: contains unprefixed damagerank (deals damagerankone damage)'],
    ]);
  });

  it('should warn for unprefixed hprank', () => {
    latexify('regains hprankthree');
    expect(warnSpy.mock.calls).toStrictEqual([
      ['Problem latexifying text: contains unprefixed hprank (regains hprankthree)'],
    ]);
  });

  it('should warn for glossterm buff', () => {
    latexify('you are \\glossterm{braced}');
    expect(warnSpy.mock.calls).toStrictEqual([
      ['Problem latexifying text: contains glossterm{buff} (you are \\glossterm{braced})'],
    ]);
  });
});
