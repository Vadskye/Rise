/**
 * Typed slot-pattern DSL with construction-time shadowing and optional-flag validation (Layer 3).
 *
 * Rejects on construction:
 * - Optional groups without an explicit `capture` flag name.
 * - `rest` slots before the final position.
 * - Exact duplicate templates, literal-prefix collisions, and overlapping finite-enum slots,
 *   unless both patterns share a documented `priorityGroup` with distinct `priority` values.
 *
 * Open-ended `rest` tails are explicitly excluded from shadowing validation.
 */

import {
  advance,
  isAtEnd,
  makeErr,
  mergeErr,
  peek,
  type ParseErr,
  type ParseResult,
  type TokenCursor,
} from '@src/compiler/combinators';
import type { Token } from '@src/compiler/lexer';
import { canonicalizeWord } from '@src/compiler/normalize';

export type FiniteEnumSlotKind = 'effect' | 'defense' | 'keyword';

export type PatternSlot =
  | { readonly kind: 'literal'; readonly text: string }
  | { readonly kind: 'int'; readonly capture: string }
  | { readonly kind: 'dice'; readonly capture: string }
  | {
      readonly kind: FiniteEnumSlotKind;
      readonly capture: string;
      readonly values: readonly string[];
    }
  | {
      readonly kind: 'rest';
      readonly capture: string;
      readonly stopAt?: readonly string[];
    }
  | {
      readonly kind: 'optional';
      readonly capture?: string;
      readonly slots: readonly PatternSlot[];
    };

export interface PatternMatch {
  readonly patternId: string;
  readonly captures: Readonly<Record<string, string | readonly Token[]>>;
  readonly flags: Readonly<Record<string, boolean>>;
}

export interface PatternDef<TOut = PatternMatch> {
  readonly id: string;
  readonly slots: readonly PatternSlot[];
  readonly priority?: number;
  readonly priorityGroup?: string;
  readonly build?: (match: PatternMatch) => TOut;
}

export interface PatternRegistry<TOut = PatternMatch> {
  readonly patterns: readonly PatternDef<TOut>[];
  parse(cursor: TokenCursor): ParseResult<TOut>;
}

type AtomicSlot = Exclude<PatternSlot, { readonly kind: 'optional' }>;

function validateOptionalFlagsAndRest(
  patternId: string,
  slots: readonly PatternSlot[],
  isTopLevel: boolean,
): void {
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    if (slot.kind === 'rest' && (!isTopLevel || i !== slots.length - 1)) {
      throw new Error(
        `Pattern "${patternId}": open "rest" tail slot must only appear as the final top-level slot.`,
      );
    }
    if (slot.kind === 'optional') {
      if (typeof slot.capture !== 'string' || slot.capture.trim().length === 0) {
        throw new Error(
          `Pattern "${patternId}": optional group must declare a non-empty "capture" flag name.`,
        );
      }
      if (slot.slots.length === 0) {
        throw new Error(`Pattern "${patternId}": optional group "${slot.capture}" is empty.`);
      }
      validateOptionalFlagsAndRest(patternId, slot.slots, false);
    }
  }
}

function expandVariants(slots: readonly PatternSlot[]): readonly (readonly AtomicSlot[])[] {
  let variants: AtomicSlot[][] = [[]];
  for (const slot of slots) {
    if (slot.kind === 'optional') {
      const innerVariants = expandVariants(slot.slots);
      const next: AtomicSlot[][] = [];
      for (const prefix of variants) {
        // Variant with optional omitted.
        next.push([...prefix]);
        // Variants with optional included.
        for (const inner of innerVariants) {
          next.push([...prefix, ...inner]);
        }
      }
      variants = next;
    } else {
      for (const variant of variants) {
        variant.push(slot);
      }
    }
  }
  return variants;
}

function hasRestTail(slots: readonly AtomicSlot[]): boolean {
  return slots.some((s) => s.kind === 'rest');
}

function enumValueSet(slot: AtomicSlot): ReadonlySet<string> | undefined {
  if (slot.kind === 'effect' || slot.kind === 'defense' || slot.kind === 'keyword') {
    return new Set(slot.values.map(canonicalizeWord));
  }
  return undefined;
}

function setsOverlap(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  for (const item of a) {
    if (b.has(item)) {
      return true;
    }
  }
  return false;
}

function isSameExactSlot(a: AtomicSlot, b: AtomicSlot): boolean {
  if (a.kind !== b.kind) {
    return false;
  }
  if (a.kind === 'literal' && b.kind === 'literal') {
    return canonicalizeWord(a.text) === canonicalizeWord(b.text);
  }
  if (a.kind === 'int' || a.kind === 'dice' || a.kind === 'rest') {
    return true;
  }
  const setA = enumValueSet(a);
  const setB = enumValueSet(b);
  if (!setA || !setB || setA.size !== setB.size) {
    return false;
  }
  for (const item of setA) {
    if (!setB.has(item)) {
      return false;
    }
  }
  return true;
}

function slotsCanOverlap(a: AtomicSlot, b: AtomicSlot): 'none' | 'exact' | 'enum' {
  if (a.kind === 'literal' && b.kind === 'literal') {
    return canonicalizeWord(a.text) === canonicalizeWord(b.text) ? 'exact' : 'none';
  }
  if (a.kind === 'int' && b.kind === 'int') {
    return 'exact';
  }
  if (a.kind === 'dice' && b.kind === 'dice') {
    return 'exact';
  }
  const setA = enumValueSet(a);
  const setB = enumValueSet(b);
  if (setA && setB) {
    return setsOverlap(setA, setB) ? 'enum' : 'none';
  }
  if (setA && b.kind === 'literal') {
    return setA.has(canonicalizeWord(b.text)) ? 'enum' : 'none';
  }
  if (setB && a.kind === 'literal') {
    return setB.has(canonicalizeWord(a.text)) ? 'enum' : 'none';
  }
  return 'none';
}

function hasPriorityOverride<TOut>(a: PatternDef<TOut>, b: PatternDef<TOut>): boolean {
  return (
    typeof a.priorityGroup === 'string' &&
    a.priorityGroup.length > 0 &&
    a.priorityGroup === b.priorityGroup &&
    typeof a.priority === 'number' &&
    typeof b.priority === 'number' &&
    a.priority !== b.priority
  );
}

function checkVariantPair(
  idA: string,
  va: readonly AtomicSlot[],
  idB: string,
  vb: readonly AtomicSlot[],
): void {
  // Open-ended `rest` tails stay outside shadowing validation.
  if (hasRestTail(va) || hasRestTail(vb)) {
    return;
  }

  const minLen = Math.min(va.length, vb.length);
  let sawEnumOverlap = false;
  let allExact = va.length === vb.length;

  for (let i = 0; i < minLen; i++) {
    const overlap = slotsCanOverlap(va[i], vb[i]);
    if (overlap === 'none') {
      return;
    }
    if (overlap === 'enum') {
      sawEnumOverlap = true;
    }
    if (!isSameExactSlot(va[i], vb[i])) {
      allExact = false;
    }
  }

  if (va.length === vb.length) {
    if (allExact) {
      throw new Error(
        `Duplicate pattern template between "${idA}" and "${idB}". Place them in a documented priorityGroup with distinct priority values if intentional.`,
      );
    }
    if (sawEnumOverlap) {
      throw new Error(
        `Overlapping finite-enum slots between "${idA}" and "${idB}". Place them in a documented priorityGroup with distinct priority values if intentional.`,
      );
    }
    return;
  }

  const kind = sawEnumOverlap
    ? 'Literal-prefix / finite-enum collision'
    : 'Literal-prefix collision';
  throw new Error(
    `${kind} between "${idA}" and "${idB}". Place them in a documented priorityGroup with distinct priority values if intentional.`,
  );
}

function validateRegistry<TOut>(defs: readonly PatternDef<TOut>[]): void {
  const seenIds = new Set<string>();
  const expanded: {
    readonly def: PatternDef<TOut>;
    readonly variants: readonly (readonly AtomicSlot[])[];
  }[] = [];

  for (const def of defs) {
    if (seenIds.has(def.id)) {
      throw new Error(`Duplicate pattern id "${def.id}".`);
    }
    seenIds.add(def.id);
    validateOptionalFlagsAndRest(def.id, def.slots, true);
    expanded.push({ def, variants: expandVariants(def.slots) });
  }

  for (let i = 0; i < expanded.length; i++) {
    for (let j = i + 1; j < expanded.length; j++) {
      const a = expanded[i];
      const b = expanded[j];
      if (hasPriorityOverride(a.def, b.def)) {
        continue;
      }
      for (const va of a.variants) {
        for (const vb of b.variants) {
          checkVariantPair(a.def.id, va, b.def.id, vb);
        }
      }
    }
  }
}

interface MatchState {
  readonly cursor: TokenCursor;
  readonly captures: Record<string, string | readonly Token[]>;
  readonly flags: Record<string, boolean>;
  readonly furthestErr?: ParseErr;
}

function matchSlots(
  slots: readonly PatternSlot[],
  cursor: TokenCursor,
  captures: Record<string, string | readonly Token[]>,
  flags: Record<string, boolean>,
): { readonly ok: true; readonly state: MatchState } | ParseErr {
  let cur = cursor;
  let furthest: ParseErr | undefined;

  for (const slot of slots) {
    if (slot.kind === 'optional') {
      const flagName = slot.capture!;
      const branchCaptures = { ...captures };
      const branchFlags = { ...flags };
      const res = matchSlots(slot.slots, cur, branchCaptures, branchFlags);
      if (res.ok) {
        Object.assign(captures, res.state.captures);
        Object.assign(flags, res.state.flags);
        flags[flagName] = true;
        furthest = mergeErr(furthest, res.state.furthestErr);
        cur = res.state.cursor;
      } else {
        flags[flagName] = false;
        furthest = mergeErr(furthest, res);
      }
      continue;
    }

    if (slot.kind === 'rest') {
      const stopSet = slot.stopAt ? new Set(slot.stopAt) : undefined;
      const collected: Token[] = [];
      while (!isAtEnd(cur)) {
        const tok = peek(cur);
        if (stopSet && tok.kind === 'punct' && stopSet.has(tok.value)) {
          break;
        }
        collected.push(tok);
        cur = advance(cur);
      }
      captures[slot.capture] = collected;
      continue;
    }

    const tok = peek(cur);
    if (slot.kind === 'literal') {
      const expected = canonicalizeWord(slot.text);
      if (tok.kind === 'eof' || tok.value !== expected) {
        const err = makeErr(cur.index, [expected]);
        return mergeErr(furthest, err) ?? err;
      }
      cur = advance(cur);
      continue;
    }

    if (slot.kind === 'int' || slot.kind === 'dice') {
      if (tok.kind !== slot.kind) {
        const err = makeErr(cur.index, [slot.kind]);
        return mergeErr(furthest, err) ?? err;
      }
      captures[slot.capture] = tok.value;
      cur = advance(cur);
      continue;
    }

    const allowed = enumValueSet(slot)!;
    if (tok.kind !== 'eof' && allowed.has(tok.value)) {
      captures[slot.capture] = tok.value;
      cur = advance(cur);
      continue;
    }
    const err = makeErr(cur.index, allowed, slot.kind);
    return mergeErr(furthest, err) ?? err;
  }

  return {
    ok: true,
    state: {
      cursor: cur,
      captures,
      flags,
      ...(furthest !== undefined ? { furthestErr: furthest } : {}),
    },
  };
}

/**
 * Constructs a validated, immutable slot-pattern registry.
 * Higher `priority` values are tried before lower ones (default 0).
 */
export function createPatternRegistry<TOut = PatternMatch>(
  defs: readonly PatternDef<TOut>[],
): PatternRegistry<TOut> {
  validateRegistry(defs);
  const ordered = [...defs].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));

  return {
    patterns: ordered,
    parse(cursor: TokenCursor): ParseResult<TOut> {
      let furthest: ParseErr | undefined;
      for (const def of ordered) {
        const captures: Record<string, string | readonly Token[]> = {};
        const flags: Record<string, boolean> = {};
        const res = matchSlots(def.slots, cursor, captures, flags);
        if (res.ok) {
          const match: PatternMatch = {
            patternId: def.id,
            captures: res.state.captures,
            flags: res.state.flags,
          };
          const value = (def.build ? def.build(match) : match) as TOut;
          const merged = mergeErr(furthest, res.state.furthestErr);
          return {
            ok: true,
            value,
            cursor: res.state.cursor,
            ...(merged !== undefined ? { furthestErr: merged } : {}),
          };
        }
        furthest = mergeErr(furthest, res);
      }
      return furthest ?? makeErr(cursor.index, ['pattern']);
    },
  };
}
