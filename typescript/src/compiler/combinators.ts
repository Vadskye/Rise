/**
 * Immutable TokenCursor and compositional parser combinators (Layer 2).
 * Implements furthest-pos ParseErr merging with expected-set union only on equal pos.
 */

import { lex, type Token, type TokenKind } from '@src/compiler/lexer';
import { canonicalizeWord } from '@src/compiler/normalize';

export interface TokenCursor {
  readonly index: number;
  readonly tokens: readonly Token[];
  readonly source: string;
}

export interface ParseErr {
  readonly ok: false;
  readonly pos: number;
  readonly expected: ReadonlySet<string>;
  readonly label?: string;
}

export interface ParseOk<T> {
  readonly ok: true;
  readonly value: T;
  readonly cursor: TokenCursor;
  readonly furthestErr?: ParseErr;
}

export type ParseResult<T> = ParseOk<T> | ParseErr;
export type Parser<T> = (cursor: TokenCursor) => ParseResult<T>;

export function createCursor(source: string, tokens?: readonly Token[]): TokenCursor {
  return { index: 0, tokens: tokens ?? lex(source), source };
}

export function peek(cursor: TokenCursor): Token {
  if (cursor.index < cursor.tokens.length) {
    return cursor.tokens[cursor.index];
  }
  return cursor.tokens[cursor.tokens.length - 1];
}

export function isAtEnd(cursor: TokenCursor): boolean {
  return peek(cursor).kind === 'eof';
}

export function advance(cursor: TokenCursor): TokenCursor {
  if (isAtEnd(cursor)) {
    return cursor;
  }
  return { index: cursor.index + 1, tokens: cursor.tokens, source: cursor.source };
}

export function makeErr(pos: number, expected: Iterable<string>, label?: string): ParseErr {
  return {
    ok: false,
    pos,
    expected: new Set(expected),
    ...(label !== undefined ? { label } : {}),
  };
}

/**
 * Furthest-pos error merging rule:
 * unions `expected` sets ONLY when `a.pos === b.pos`; keeps strictly further error otherwise.
 */
export function mergeErr(a: ParseErr | undefined, b: ParseErr | undefined): ParseErr | undefined {
  if (!a) {
    return b;
  }
  if (!b) {
    return a;
  }
  if (a.pos > b.pos) {
    return a;
  }
  if (b.pos > a.pos) {
    return b;
  }
  const merged = new Set<string>(a.expected);
  for (const item of b.expected) {
    merged.add(item);
  }
  const label = a.label ?? b.label;
  return {
    ok: false,
    pos: a.pos,
    expected: merged,
    ...(label !== undefined ? { label } : {}),
  };
}

export function tokenKind(kind: TokenKind): Parser<Token> {
  return (cursor) => {
    const tok = peek(cursor);
    if (tok.kind === kind) {
      return { ok: true, value: tok, cursor: advance(cursor) };
    }
    return makeErr(cursor.index, [kind]);
  };
}

export function lit(text: string): Parser<Token> {
  const canonical = canonicalizeWord(text);
  return (cursor) => {
    const tok = peek(cursor);
    if (tok.kind !== 'eof' && tok.value === canonical) {
      return { ok: true, value: tok, cursor: advance(cursor) };
    }
    return makeErr(cursor.index, [canonical]);
  };
}

export function word(expected?: string): Parser<Token> {
  const canonical = expected !== undefined ? canonicalizeWord(expected) : undefined;
  return (cursor) => {
    const tok = peek(cursor);
    if (tok.kind === 'word' && (canonical === undefined || tok.value === canonical)) {
      return { ok: true, value: tok, cursor: advance(cursor) };
    }
    return makeErr(cursor.index, [canonical ?? 'word']);
  };
}

export function eof(): Parser<Token> {
  return (cursor) => {
    const tok = peek(cursor);
    if (tok.kind === 'eof') {
      return { ok: true, value: tok, cursor };
    }
    return makeErr(cursor.index, ['eof']);
  };
}

export function phrase(...words: readonly string[]): Parser<readonly Token[]> {
  return (cursor) => {
    const matched: Token[] = [];
    let cur = cursor;
    for (const w of words) {
      const canonical = canonicalizeWord(w);
      const tok = peek(cur);
      if (tok.kind === 'eof' || tok.value !== canonical) {
        return makeErr(cur.index, [canonical]);
      }
      matched.push(tok);
      cur = advance(cur);
    }
    return { ok: true, value: matched, cursor: cur };
  };
}

export function map<A, B>(parser: Parser<A>, fn: (value: A) => B): Parser<B> {
  return (cursor) => {
    const res = parser(cursor);
    if (!res.ok) {
      return res;
    }
    return {
      ok: true,
      value: fn(res.value),
      cursor: res.cursor,
      ...(res.furthestErr !== undefined ? { furthestErr: res.furthestErr } : {}),
    };
  };
}

export function label<T>(parser: Parser<T>, expectedLabel: string): Parser<T> {
  return (cursor) => {
    const res = parser(cursor);
    if (res.ok) {
      return res;
    }
    if (res.pos === cursor.index) {
      return makeErr(res.pos, [expectedLabel], expectedLabel);
    }
    return {
      ok: false,
      pos: res.pos,
      expected: res.expected,
      label: res.label ?? expectedLabel,
    };
  };
}

export function alt<T>(...parsers: readonly Parser<T>[]): Parser<T> {
  return (cursor) => {
    let furthest: ParseErr | undefined;
    for (const parser of parsers) {
      const res = parser(cursor);
      if (res.ok) {
        const merged = mergeErr(furthest, res.furthestErr);
        return {
          ok: true,
          value: res.value,
          cursor: res.cursor,
          ...(merged !== undefined ? { furthestErr: merged } : {}),
        };
      }
      furthest = mergeErr(furthest, res);
    }
    return furthest ?? makeErr(cursor.index, ['alternative']);
  };
}

export function opt<T>(parser: Parser<T>): Parser<T | undefined> {
  return (cursor) => {
    const res = parser(cursor);
    if (res.ok) {
      return res;
    }
    return {
      ok: true,
      value: undefined,
      cursor,
      furthestErr: res,
    };
  };
}

export function many<T>(parser: Parser<T>): Parser<readonly T[]> {
  return (cursor) => {
    const values: T[] = [];
    let cur = cursor;
    let furthest: ParseErr | undefined;
    while (true) {
      const res = parser(cur);
      if (!res.ok) {
        furthest = mergeErr(furthest, res);
        break;
      }
      furthest = mergeErr(furthest, res.furthestErr);
      if (res.cursor.index === cur.index) {
        break;
      }
      values.push(res.value);
      cur = res.cursor;
    }
    return {
      ok: true,
      value: values,
      cursor: cur,
      ...(furthest !== undefined ? { furthestErr: furthest } : {}),
    };
  };
}

export function many1<T>(parser: Parser<T>): Parser<readonly T[]> {
  return (cursor) => {
    const first = parser(cursor);
    if (!first.ok) {
      return first;
    }
    const rest = many(parser)(first.cursor);
    const furthest = mergeErr(first.furthestErr, rest.ok ? rest.furthestErr : rest);
    if (!rest.ok) {
      return furthest ?? rest;
    }
    return {
      ok: true,
      value: [first.value, ...rest.value],
      cursor: rest.cursor,
      ...(furthest !== undefined ? { furthestErr: furthest } : {}),
    };
  };
}

export function seq<A, B>(p1: Parser<A>, p2: Parser<B>): Parser<readonly [A, B]>;
export function seq<A, B, C>(
  p1: Parser<A>,
  p2: Parser<B>,
  p3: Parser<C>,
): Parser<readonly [A, B, C]>;
export function seq<A, B, C, D>(
  p1: Parser<A>,
  p2: Parser<B>,
  p3: Parser<C>,
  p4: Parser<D>,
): Parser<readonly [A, B, C, D]>;
export function seq<A, B, C, D, E>(
  p1: Parser<A>,
  p2: Parser<B>,
  p3: Parser<C>,
  p4: Parser<D>,
  p5: Parser<E>,
): Parser<readonly [A, B, C, D, E]>;
export function seq(...parsers: readonly Parser<unknown>[]): Parser<readonly unknown[]> {
  return (cursor) => {
    const values: unknown[] = [];
    let cur = cursor;
    let furthest: ParseErr | undefined;
    for (const parser of parsers) {
      const res = parser(cur);
      if (!res.ok) {
        return mergeErr(furthest, res) ?? res;
      }
      furthest = mergeErr(furthest, res.furthestErr);
      values.push(res.value);
      cur = res.cursor;
    }
    return {
      ok: true,
      value: values,
      cursor: cur,
      ...(furthest !== undefined ? { furthestErr: furthest } : {}),
    };
  };
}

export function sepBy1<T, S>(item: Parser<T>, separator: Parser<S>): Parser<readonly T[]> {
  return (cursor) => {
    const first = item(cursor);
    if (!first.ok) {
      return first;
    }
    const tail = many(map(seq(separator, item), ([, val]) => val))(first.cursor);
    const furthest = mergeErr(first.furthestErr, tail.ok ? tail.furthestErr : tail);
    if (!tail.ok) {
      return furthest ?? tail;
    }
    return {
      ok: true,
      value: [first.value, ...tail.value],
      cursor: tail.cursor,
      ...(furthest !== undefined ? { furthestErr: furthest } : {}),
    };
  };
}

export function sepBy<T, S>(item: Parser<T>, separator: Parser<S>): Parser<readonly T[]> {
  return (cursor) => {
    const res = sepBy1(item, separator)(cursor);
    if (res.ok) {
      return res;
    }
    return { ok: true, value: [], cursor, furthestErr: res };
  };
}

export function between<O, T, C>(open: Parser<O>, inner: Parser<T>, close: Parser<C>): Parser<T> {
  return map(seq(open, inner, close), ([, val]) => val);
}

/**
 * Consumes tokens until encountering `eof` or a `punct` token matching `stopChars`
 * (or any `punct` if `stopChars` is omitted). Does not consume the stop token.
 */
export function untilPunct(stopChars?: readonly string[]): Parser<readonly Token[]> {
  const stopSet = stopChars ? new Set(stopChars) : undefined;
  return (cursor) => {
    const collected: Token[] = [];
    let cur = cursor;
    while (!isAtEnd(cur)) {
      const tok = peek(cur);
      if (tok.kind === 'punct' && (stopSet === undefined || stopSet.has(tok.value))) {
        break;
      }
      collected.push(tok);
      cur = advance(cur);
    }
    return { ok: true, value: collected, cursor: cur };
  };
}
