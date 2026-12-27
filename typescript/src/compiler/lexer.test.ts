import { describe, expect, it } from 'vitest';
import {
  alt,
  between,
  createCursor,
  eof,
  label,
  lit,
  many,
  map,
  opt,
  phrase,
  sepBy,
  seq,
  tokenKind,
  untilPunct,
  word,
} from '@src/compiler/combinators';
import { lex } from '@src/compiler/lexer';
import { normalizeUnitText } from '@src/compiler/normalize';

describe('lex', () => {
  it('emits dice, range, ordinal, percent, and punct tokens', () => {
    const tokens = lex('2d6 3-5 1st 50%.');
    expect(tokens.map((t) => [t.kind, t.value])).toEqual([
      ['dice', '2d6'],
      ['range', '3-5'],
      ['ordinal', '1st'],
      ['int', '50'],
      ['percent', '%'],
      ['punct', '.'],
      ['eof', ''],
    ]);
  });

  it('keeps unsigned ints separate from plus and minus operators', () => {
    const tokens = lex('1+2 -3 1-2d6');
    expect(tokens.map((t) => [t.kind, t.value])).toEqual([
      ['int', '1'],
      ['plus', '+'],
      ['int', '2'],
      ['minus', '-'],
      ['int', '3'],
      ['int', '1'],
      ['minus', '-'],
      ['dice', '2d6'],
      ['eof', ''],
    ]);
  });

  it('emits macro and unknown tokens without throwing', () => {
    const tokens = lex('Foo \\unknownOp @ §');
    expect(tokens.map((t) => [t.kind, t.value])).toEqual([
      ['word', 'foo'],
      ['macro', '\\unknownOp'],
      ['unknown', '@'],
      ['unknown', '§'],
      ['eof', ''],
    ]);
  });

  it('canonicalizes words with curly apostrophes and keeps alphabetic hyphens', () => {
    const tokens = lex('Target\u2019s Size-Based strike-2');
    expect(tokens.map((t) => [t.kind, t.value])).toEqual([
      ['word', "target's"],
      ['word', 'size-based'],
      ['word', 'strike'],
      ['minus', '-'],
      ['int', '2'],
      ['eof', ''],
    ]);
  });

  it('preserves exact SourceSpan offsets into the normalized string', () => {
    const normalized = normalizeUnitText('Deal \\damageranktwo. Gain \\braced.');
    const tokens = lex(normalized);
    for (const tok of tokens) {
      expect(tok.raw).toBe(normalized.slice(tok.span.start, tok.span.end));
    }
    expect(tokens.filter((t) => t.kind === 'punct' && t.value === '.').length).toBe(2);
  });
});

describe('combinators', () => {
  it('parses multi-sentence constructs directly over a single token stream', () => {
    const sentenceParser = seq(untilPunct(['.']), lit('.'));
    const twoSentences = seq(
      map(sentenceParser, ([tokens]) => tokens.map((t) => t.value)),
      map(sentenceParser, ([tokens]) => tokens.map((t) => t.value)),
      eof(),
    );
    const res = twoSentences(createCursor('Deal 2d6 damage. Gain braced.'));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value[0]).toEqual(['deal', '2d6', 'damage']);
      expect(res.value[1]).toEqual(['gain', 'braced']);
    }
  });

  it('unions expected sets in alt only when failure positions are equal', () => {
    const p = alt(lit('deal'), lit('gain'));
    const res = p(createCursor('push'));
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.pos).toBe(0);
      expect([...res.expected].sort()).toEqual(['deal', 'gain']);
    }
  });

  it('keeps strictly further failure in alt without unioning earlier expected sets', () => {
    const p = alt(
      map(seq(lit('deal'), lit('fire'), lit('damage')), (tokens) => tokens[0]),
      lit('gain'),
    );
    const res = p(createCursor('deal cold damage'));
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.pos).toBe(1);
      expect([...res.expected]).toEqual(['fire']);
    }
  });

  it('propagates furthest error through opt and seq', () => {
    const optionalPrefix = opt(seq(lit('until'), lit('end'), lit('of'), lit('turn')));
    const combined = seq(optionalPrefix, lit('gain'));
    const res = combined(createCursor('until end tomorrow'));
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.pos).toBe(2);
      expect([...res.expected]).toEqual(['of']);
    }
  });

  it('supports sepBy, between, phrase, word, and label', () => {
    const listParser = between(lit('('), sepBy(tokenKind('int'), lit(',')), lit(')'));
    const res = listParser(createCursor('(1, 2, 3)'));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.map((t) => t.value)).toEqual(['1', '2', '3']);
    }
    const labeled = label(
      seq(phrase('gain', 'braced'), word()),
      'buff clause',
    )(createCursor('lose'));
    expect(labeled.ok).toBe(false);
    if (!labeled.ok) {
      expect([...labeled.expected]).toEqual(['buff clause']);
    }
  });

  it('terminates many safely even on zero-width parsers', () => {
    const res = many(opt(lit('never')))(createCursor('deal'));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value).toEqual([]);
      expect(res.cursor.index).toBe(0);
    }
  });
});
