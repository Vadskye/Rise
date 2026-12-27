/**
 * Total single-pass lexer over normalized rules text (Layer 1).
 * Preserves exact SourceSpan offsets into the normalized string and never throws.
 */

import { canonicalizeWord } from '@src/compiler/normalize';
import type { SourceSpan } from '@src/compiler/types';

export type TokenKind =
  | 'word'
  | 'int'
  | 'plus'
  | 'minus'
  | 'dice'
  | 'range'
  | 'ordinal'
  | 'percent'
  | 'punct'
  | 'macro'
  | 'eof'
  | 'unknown';

export interface Token {
  readonly kind: TokenKind;
  readonly value: string;
  readonly raw: string;
  readonly span: SourceSpan;
}

const ASCII_LETTER_RE = /[A-Za-z]/;
const DIGIT_RE = /[0-9]/;
const WHITESPACE_RE = /\s/;
const PUNCT_CHARS: ReadonlySet<string> = new Set([
  '.',
  ',',
  ';',
  ':',
  '(',
  ')',
  '[',
  ']',
  '{',
  '}',
  '!',
  '?',
  '"',
  '/',
]);

function readDigits(source: string, start: number): number {
  let i = start;
  while (i < source.length && DIGIT_RE.test(source[i])) {
    i++;
  }
  return i;
}

function isBoundaryAfterAlnum(source: string, pos: number): boolean {
  if (pos >= source.length) {
    return true;
  }
  return !ASCII_LETTER_RE.test(source[pos]) && !DIGIT_RE.test(source[pos]);
}

function lexNumberLike(source: string, start: number): { kind: TokenKind; end: number } {
  const intEnd = readDigits(source, start);

  // Dice notation: e.g. `2d6` (must not run into trailing word/digit chars).
  if (intEnd < source.length && (source[intEnd] === 'd' || source[intEnd] === 'D')) {
    const sidesEnd = readDigits(source, intEnd + 1);
    if (sidesEnd > intEnd + 1 && isBoundaryAfterAlnum(source, sidesEnd)) {
      return { kind: 'dice', end: sidesEnd };
    }
  }

  // Ordinal notation: e.g. `1st`, `2nd`, `3rd`, `4th`.
  if (intEnd + 2 <= source.length) {
    const suffix = source.slice(intEnd, intEnd + 2).toLowerCase();
    if (
      (suffix === 'st' || suffix === 'nd' || suffix === 'rd' || suffix === 'th') &&
      isBoundaryAfterAlnum(source, intEnd + 2)
    ) {
      return { kind: 'ordinal', end: intEnd + 2 };
    }
  }

  // Numeric range: e.g. `3-5` (do not swallow `1-2d6` as a range).
  if (intEnd < source.length && source[intEnd] === '-') {
    const rightEnd = readDigits(source, intEnd + 1);
    if (rightEnd > intEnd + 1) {
      const followedByDice =
        rightEnd < source.length &&
        (source[rightEnd] === 'd' || source[rightEnd] === 'D') &&
        readDigits(source, rightEnd + 1) > rightEnd + 1;
      if (!followedByDice) {
        return { kind: 'range', end: rightEnd };
      }
    }
  }

  return { kind: 'int', end: intEnd };
}

function lexWord(source: string, start: number): number {
  let i = start;
  while (i < source.length && ASCII_LETTER_RE.test(source[i])) {
    i++;
  }
  // Allow internal apostrophes (`can't`) and alphabetic hyphens (`Size-Based`),
  // never consuming a trailing `-2` or dangling punctuation.
  while (i < source.length) {
    const ch = source[i];
    if ((ch === "'" || ch === '\u2019' || ch === '-') && i + 1 < source.length) {
      if (ASCII_LETTER_RE.test(source[i + 1])) {
        i++;
        while (i < source.length && ASCII_LETTER_RE.test(source[i])) {
          i++;
        }
        continue;
      }
    }
    break;
  }
  return i;
}

/**
 * Lexes normalized text into a total token stream ending with `eof`.
 * Unrecognized characters emit `unknown` tokens rather than throwing.
 */
export function lex(source: string): readonly Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < source.length) {
    const ch = source[i];

    if (WHITESPACE_RE.test(ch)) {
      i++;
      continue;
    }

    if (ch === '\\') {
      if (i + 1 < source.length && ASCII_LETTER_RE.test(source[i + 1])) {
        let end = i + 1;
        while (end < source.length && ASCII_LETTER_RE.test(source[end])) {
          end++;
        }
        const raw = source.slice(i, end);
        tokens.push({ kind: 'macro', value: raw, raw, span: { start: i, end } });
        i = end;
        continue;
      }
      tokens.push({ kind: 'unknown', value: ch, raw: ch, span: { start: i, end: i + 1 } });
      i++;
      continue;
    }

    if (DIGIT_RE.test(ch)) {
      const { kind, end } = lexNumberLike(source, i);
      const raw = source.slice(i, end);
      const value = kind === 'ordinal' || kind === 'dice' ? canonicalizeWord(raw) : raw;
      tokens.push({ kind, value, raw, span: { start: i, end } });
      i = end;
      continue;
    }

    if (ch === '+') {
      tokens.push({ kind: 'plus', value: ch, raw: ch, span: { start: i, end: i + 1 } });
      i++;
      continue;
    }

    if (ch === '-') {
      tokens.push({ kind: 'minus', value: ch, raw: ch, span: { start: i, end: i + 1 } });
      i++;
      continue;
    }

    if (ch === '%') {
      tokens.push({ kind: 'percent', value: ch, raw: ch, span: { start: i, end: i + 1 } });
      i++;
      continue;
    }

    if (PUNCT_CHARS.has(ch)) {
      tokens.push({ kind: 'punct', value: ch, raw: ch, span: { start: i, end: i + 1 } });
      i++;
      continue;
    }

    if (ASCII_LETTER_RE.test(ch)) {
      const end = lexWord(source, i);
      const raw = source.slice(i, end);
      tokens.push({
        kind: 'word',
        value: canonicalizeWord(raw),
        raw,
        span: { start: i, end },
      });
      i = end;
      continue;
    }

    tokens.push({ kind: 'unknown', value: ch, raw: ch, span: { start: i, end: i + 1 } });
    i++;
  }

  tokens.push({
    kind: 'eof',
    value: '',
    raw: '',
    span: { start: source.length, end: source.length },
  });
  return tokens;
}
