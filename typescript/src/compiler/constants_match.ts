/**
 * Whitespace-collapsed boilerplate constant matcher for the Rise rules compiler (Layer 1).
 * Matches whole-field and standalone-sentence occurrences of all 12 constants exported by
 * `@src/abilities/constants` before general parsing.
 */

import {
  BARRIER_COOLDOWN,
  BLEEDING_HALF,
  BRIEF_COOLDOWN,
  BRIEF_PRONE,
  BURNING_HALF,
  CRIT_BECOMES_CONDITION,
  DELAYED_HALF,
  EXCEPT_NOT_DEEP,
  INJURY_CRIT,
  MINOR_STAMINA,
  MULTIHIT_CRIT,
  POISON_CRIT,
} from '@src/abilities/constants';
import type { SourceSpan } from '@src/compiler/types';

export type BoilerplateConstantKey =
  | 'MULTIHIT_CRIT'
  | 'POISON_CRIT'
  | 'DELAYED_HALF'
  | 'BURNING_HALF'
  | 'BLEEDING_HALF'
  | 'MINOR_STAMINA'
  | 'EXCEPT_NOT_DEEP'
  | 'BARRIER_COOLDOWN'
  | 'BRIEF_COOLDOWN'
  | 'INJURY_CRIT'
  | 'CRIT_BECOMES_CONDITION'
  | 'BRIEF_PRONE';

export const BOILERPLATE_CONSTANTS: Readonly<Record<BoilerplateConstantKey, string>> =
  Object.freeze({
    MULTIHIT_CRIT,
    POISON_CRIT,
    DELAYED_HALF,
    BURNING_HALF,
    BLEEDING_HALF,
    MINOR_STAMINA,
    EXCEPT_NOT_DEEP,
    BARRIER_COOLDOWN,
    BRIEF_COOLDOWN,
    INJURY_CRIT,
    CRIT_BECOMES_CONDITION,
    BRIEF_PRONE,
  });

/** Collapses all whitespace runs to single spaces and normalizes curly apostrophes. */
export function collapseWhitespace(text: string): string {
  return text
    .replace(/\u2019/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

const CONSTANT_BY_COLLAPSED: ReadonlyMap<string, BoilerplateConstantKey> = new Map(
  (Object.entries(BOILERPLATE_CONSTANTS) as [BoilerplateConstantKey, string][]).map(
    ([key, value]) => [collapseWhitespace(value), key],
  ),
);

export interface ConstantSentenceMatch extends SourceSpan {
  readonly key: BoilerplateConstantKey;
  readonly text: string;
}

export interface ConstantExtractionResult {
  readonly collapsedText: string;
  readonly wholeMatch?: BoilerplateConstantKey;
  readonly matches: readonly ConstantSentenceMatch[];
  readonly remainderSentences: readonly string[];
  readonly remainderText: string;
}

/** Returns the boilerplate constant key if the entire whitespace-collapsed field matches. */
export function matchWholeConstant(text: string): BoilerplateConstantKey | undefined {
  const collapsed = collapseWhitespace(text);
  if (collapsed.length === 0) {
    return undefined;
  }
  return CONSTANT_BY_COLLAPSED.get(collapsed);
}

interface SentenceSlice extends SourceSpan {
  readonly text: string;
}

/**
 * Splits a whitespace-collapsed string into standalone sentences while preserving
 * trailing sentence punctuation and half-open `[start, end)` offsets.
 */
function splitSentences(collapsed: string): readonly SentenceSlice[] {
  const slices: SentenceSlice[] = [];
  let start = 0;
  for (let i = 0; i < collapsed.length; i++) {
    const ch = collapsed[i];
    if (ch === '.' || ch === '!' || ch === '?') {
      const isEnd = i + 1 === collapsed.length;
      const isBoundary = i + 1 < collapsed.length && collapsed[i + 1] === ' ';
      if (isEnd || isBoundary) {
        const end = i + 1;
        const text = collapsed.slice(start, end).trim();
        if (text.length > 0) {
          const leadingOffset = collapsed.slice(start, end).indexOf(text);
          slices.push({
            text,
            start: start + leadingOffset,
            end: start + leadingOffset + text.length,
          });
        }
        start = end;
      }
    }
  }
  if (start < collapsed.length) {
    const tail = collapsed.slice(start).trim();
    if (tail.length > 0) {
      const leadingOffset = collapsed.slice(start).indexOf(tail);
      slices.push({
        text: tail,
        start: start + leadingOffset,
        end: start + leadingOffset + tail.length,
      });
    }
  }
  return slices;
}

/**
 * Matches a field against all 12 boilerplate constants as either a whole field
 * or standalone sentences inside a multi-sentence `effect`, `crit`, or `exceptThat` string.
 */
export function extractConstantMatches(text: string): ConstantExtractionResult {
  const collapsedText = collapseWhitespace(text);
  if (collapsedText.length === 0) {
    return {
      collapsedText,
      matches: [],
      remainderSentences: [],
      remainderText: '',
    };
  }

  const wholeMatch = CONSTANT_BY_COLLAPSED.get(collapsedText);
  if (wholeMatch !== undefined) {
    return {
      collapsedText,
      wholeMatch,
      matches: [{ key: wholeMatch, text: collapsedText, start: 0, end: collapsedText.length }],
      remainderSentences: [],
      remainderText: '',
    };
  }

  const matches: ConstantSentenceMatch[] = [];
  const remainderSentences: string[] = [];

  for (const sentence of splitSentences(collapsedText)) {
    const key = CONSTANT_BY_COLLAPSED.get(sentence.text);
    if (key !== undefined) {
      matches.push({ key, text: sentence.text, start: sentence.start, end: sentence.end });
    } else {
      remainderSentences.push(sentence.text);
    }
  }

  return {
    collapsedText,
    matches,
    remainderSentences,
    remainderText: remainderSentences.join(' '),
  };
}
