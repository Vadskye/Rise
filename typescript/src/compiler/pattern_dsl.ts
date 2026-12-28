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

export type PatternValidationIssueKind =
  | 'duplicate_id'
  | 'invalid_slot'
  | 'duplicate_template'
  | 'overlapping_enum'
  | 'literal_prefix_enum_collision'
  | 'literal_prefix_collision';

export interface PatternValidationIssue {
  readonly kind: PatternValidationIssueKind;
  readonly patternIds: readonly string[];
  readonly message: string;
}

/** Concise string-template builder producing validated `PatternDef` records. */
export interface PatternBuilder<TOut> {
  (
    id: string,
    template: string,
    build: (match: PatternMatch) => TOut,
    opts?: { readonly priority?: number; readonly priorityGroup?: string },
  ): PatternDef<TOut>;
}

type AtomicSlot = Exclude<PatternSlot, { readonly kind: 'optional' }>;

function readTemplateTokens(patternId: string, template: string): readonly string[] {
  const tokens: string[] = [];
  let i = 0;
  while (i < template.length) {
    while (i < template.length && /\s/.test(template[i])) {
      i++;
    }
    if (i >= template.length) {
      break;
    }
    const ch = template[i];
    if (ch === '[') {
      let end = i + 1;
      while (end < template.length && template[end] !== ']') {
        if (template[end] === '[') {
          throw new Error(
            `Pattern "${patternId}": nested optional group "[" is not supported in template.`,
          );
        }
        end++;
      }
      if (end >= template.length) {
        throw new Error(`Pattern "${patternId}": unclosed optional group "[" in template.`);
      }
      tokens.push(template.slice(i, end + 1));
      i = end + 1;
      continue;
    }
    if (ch === ']') {
      throw new Error(`Pattern "${patternId}": unexpected "]" in template.`);
    }
    let end = i;
    while (
      end < template.length &&
      !/\s/.test(template[end]) &&
      template[end] !== '[' &&
      template[end] !== ']'
    ) {
      end++;
    }
    tokens.push(template.slice(i, end));
    i = end;
  }
  return tokens;
}

function compileSingleTemplateToken(
  patternId: string,
  token: string,
  enumSets: Readonly<Record<string, readonly string[]>>,
  isTopLevel: boolean,
  isLast: boolean,
): PatternSlot {
  if (token.startsWith('[')) {
    const inner = token.slice(1, -1).trim();
    const colonIdx = inner.indexOf(':');
    if (colonIdx === -1) {
      throw new Error(
        `Pattern "${patternId}": optional group "${token}" must declare an explicit "flag:" prefix.`,
      );
    }
    const flagName = inner.slice(0, colonIdx).trim();
    if (flagName.length === 0 || /\s/.test(flagName)) {
      throw new Error(
        `Pattern "${patternId}": optional group "${token}" has an invalid capture flag name "${flagName}".`,
      );
    }
    const body = inner.slice(colonIdx + 1).trim();
    const innerTokens = readTemplateTokens(patternId, body);
    if (innerTokens.length === 0) {
      throw new Error(`Pattern "${patternId}": optional group "${flagName}" is empty.`);
    }
    const innerSlots = innerTokens.map((innerTok, idx) =>
      compileSingleTemplateToken(
        patternId,
        innerTok,
        enumSets,
        false,
        idx === innerTokens.length - 1,
      ),
    );
    return { kind: 'optional', capture: flagName, slots: innerSlots };
  }

  if (token.startsWith('{') && token.endsWith('}')) {
    const spec = token.slice(1, -1);
    const colonIdx = spec.indexOf(':');
    if (colonIdx === -1) {
      throw new Error(
        `Pattern "${patternId}": placeholder "${token}" must have the form "{name:type}".`,
      );
    }
    const capture = spec.slice(0, colonIdx).trim();
    if (capture.length === 0 || /\s/.test(capture)) {
      throw new Error(
        `Pattern "${patternId}": placeholder "${token}" has an invalid capture name "${capture}".`,
      );
    }
    const typeSpec = spec.slice(colonIdx + 1).trim();
    if (typeSpec.length === 0) {
      throw new Error(`Pattern "${patternId}": placeholder "${token}" is missing a slot type.`);
    }

    if (typeSpec === 'int') {
      return { kind: 'int', capture };
    }
    if (typeSpec === 'dice') {
      return { kind: 'dice', capture };
    }
    if (typeSpec === '...') {
      if (!isTopLevel || !isLast) {
        throw new Error(
          `Pattern "${patternId}": open "rest" tail slot must only appear as the final top-level slot.`,
        );
      }
      return { kind: 'rest', capture };
    }
    if (typeSpec === 'effect' || typeSpec === 'defense') {
      if (!Object.prototype.hasOwnProperty.call(enumSets, typeSpec)) {
        throw new Error(
          `Pattern "${patternId}": missing required enum set "${typeSpec}" for placeholder "${token}".`,
        );
      }
      const values = enumSets[typeSpec];
      if (values.length === 0) {
        throw new Error(
          `Pattern "${patternId}": enum set "${typeSpec}" for placeholder "${token}" is empty.`,
        );
      }
      return { kind: typeSpec, capture, values };
    }
    if (typeSpec.includes('|')) {
      const options = typeSpec.split('|');
      for (const option of options) {
        if (option.trim().length === 0) {
          throw new Error(
            `Pattern "${patternId}": inline keyword list "${token}" contains an empty option.`,
          );
        }
      }
      return { kind: 'keyword', capture, values: options };
    }
    if (!Object.prototype.hasOwnProperty.call(enumSets, typeSpec)) {
      throw new Error(
        `Pattern "${patternId}": unknown slot kind or enum key "${typeSpec}" in placeholder "${token}".`,
      );
    }
    const values = enumSets[typeSpec];
    if (values.length === 0) {
      throw new Error(
        `Pattern "${patternId}": enum set "${typeSpec}" for placeholder "${token}" is empty.`,
      );
    }
    return { kind: 'keyword', capture, values };
  }

  if (token.includes('{') || token.includes('}')) {
    throw new Error(`Pattern "${patternId}": malformed placeholder token "${token}".`);
  }

  return { kind: 'literal', text: token };
}

/**
 * Compiles a terse space-delimited pattern template into standard `PatternSlot[]`.
 * Throws loudly on unknown kinds/enum keys, unclosed or nested `[`, missing `flag:`,
 * empty inline keyword options, or non-final / optional `{name:...}` rest tails.
 */
export function compilePatternTemplate(
  patternId: string,
  template: string,
  enumSets: Readonly<Record<string, readonly string[]>>,
): readonly PatternSlot[] {
  const tokens = readTemplateTokens(patternId, template);
  if (tokens.length === 0) {
    throw new Error(`Pattern "${patternId}": template must not be empty.`);
  }
  const slots = tokens.map((tok, idx) =>
    compileSingleTemplateToken(patternId, tok, enumSets, true, idx === tokens.length - 1),
  );
  const errors: string[] = [];
  validateOptionalFlagsAndRest(patternId, slots, true, errors);
  if (errors.length > 0) {
    throw new Error(errors[0]);
  }
  return slots;
}

/** Creates a reusable builder that compiles string templates into `PatternDef<TOut>`. */
export function createPatternBuilder<TOut>(
  enumSets: Readonly<Record<string, readonly string[]>>,
): PatternBuilder<TOut> {
  return (id, template, build, opts) => ({
    id,
    slots: compilePatternTemplate(id, template, enumSets),
    build,
    ...(opts?.priority !== undefined ? { priority: opts.priority } : {}),
    ...(opts?.priorityGroup !== undefined ? { priorityGroup: opts.priorityGroup } : {}),
  });
}

function validateOptionalFlagsAndRest(
  patternId: string,
  slots: readonly PatternSlot[],
  isTopLevel: boolean,
  errors: string[],
): boolean {
  let valid = true;
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    if (slot.kind === 'rest' && (!isTopLevel || i !== slots.length - 1)) {
      errors.push(
        `Pattern "${patternId}": open "rest" tail slot must only appear as the final top-level slot.`,
      );
      valid = false;
    }
    if (slot.kind === 'optional') {
      if (typeof slot.capture !== 'string' || slot.capture.trim().length === 0) {
        errors.push(
          `Pattern "${patternId}": optional group must declare a non-empty "capture" flag name.`,
        );
        valid = false;
      }
      if (slot.slots.length === 0) {
        errors.push(`Pattern "${patternId}": optional group "${slot.capture}" is empty.`);
        valid = false;
      }
      if (!validateOptionalFlagsAndRest(patternId, slot.slots, false, errors)) {
        valid = false;
      }
    }
  }
  return valid;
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
):
  | { readonly key: string; readonly kind: PatternValidationIssueKind; readonly message: string }
  | undefined {
  // Open-ended `rest` tails stay outside shadowing validation.
  if (hasRestTail(va) || hasRestTail(vb)) {
    return undefined;
  }

  const minLen = Math.min(va.length, vb.length);
  let sawEnumOverlap = false;
  let allExact = va.length === vb.length;

  for (let i = 0; i < minLen; i++) {
    const overlap = slotsCanOverlap(va[i], vb[i]);
    if (overlap === 'none') {
      return undefined;
    }
    if (overlap === 'enum') {
      sawEnumOverlap = true;
    }
    if (!isSameExactSlot(va[i], vb[i])) {
      allExact = false;
    }
  }

  let label:
    | 'Duplicate pattern template'
    | 'Overlapping finite-enum slots'
    | 'Literal-prefix / finite-enum collision'
    | 'Literal-prefix collision';
  let kind: PatternValidationIssueKind;

  if (va.length === vb.length) {
    if (allExact) {
      label = 'Duplicate pattern template';
      kind = 'duplicate_template';
    } else if (sawEnumOverlap) {
      label = 'Overlapping finite-enum slots';
      kind = 'overlapping_enum';
    } else {
      return undefined;
    }
  } else {
    if (sawEnumOverlap) {
      label = 'Literal-prefix / finite-enum collision';
      kind = 'literal_prefix_enum_collision';
    } else {
      label = 'Literal-prefix collision';
      kind = 'literal_prefix_collision';
    }
  }

  return {
    key: `${idA}\0${idB}\0${label}`,
    kind,
    message: `${label} between "${idA}" and "${idB}". Place them in a documented priorityGroup with distinct priority values if intentional.`,
  };
}

/**
 * Collects all validation issues (duplicate ids, invalid slots, and shadowing collisions)
 * across a list of pattern definitions without throwing.
 */
export function collectPatternRegistryIssues<TOut>(
  defs: readonly PatternDef<TOut>[],
): readonly PatternValidationIssue[] {
  const seenIds = new Set<string>();
  const issues: PatternValidationIssue[] = [];
  const expanded: {
    readonly def: PatternDef<TOut>;
    readonly variants: readonly (readonly AtomicSlot[])[];
  }[] = [];

  for (const def of defs) {
    const isDuplicateId = seenIds.has(def.id);
    if (isDuplicateId) {
      issues.push({
        kind: 'duplicate_id',
        patternIds: [def.id],
        message: `Duplicate pattern id "${def.id}".`,
      });
    } else {
      seenIds.add(def.id);
    }
    const slotErrors: string[] = [];
    const slotsValid = validateOptionalFlagsAndRest(def.id, def.slots, true, slotErrors);
    for (const message of slotErrors) {
      issues.push({
        kind: 'invalid_slot',
        patternIds: [def.id],
        message,
      });
    }
    if (!isDuplicateId && slotsValid) {
      expanded.push({ def, variants: expandVariants(def.slots) });
    }
  }

  const seenPairErrors = new Set<string>();
  for (let i = 0; i < expanded.length; i++) {
    for (let j = i + 1; j < expanded.length; j++) {
      const a = expanded[i];
      const b = expanded[j];
      if (hasPriorityOverride(a.def, b.def)) {
        continue;
      }
      for (const va of a.variants) {
        for (const vb of b.variants) {
          const hit = checkVariantPair(a.def.id, va, b.def.id, vb);
          if (hit && !seenPairErrors.has(hit.key)) {
            seenPairErrors.add(hit.key);
            issues.push({
              kind: hit.kind,
              patternIds: [a.def.id, b.def.id],
              message: hit.message,
            });
          }
        }
      }
    }
  }

  return issues;
}

function validateRegistry<TOut>(defs: readonly PatternDef<TOut>[]): void {
  const issues = collectPatternRegistryIssues(defs);
  if (issues.length === 1) {
    throw new Error(issues[0].message);
  }
  if (issues.length > 1) {
    throw new Error(
      `Pattern registry validation failed with ${issues.length} error(s):\n` +
        issues.map((issue, idx) => `  ${idx + 1}. ${issue.message}`).join('\n'),
    );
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
