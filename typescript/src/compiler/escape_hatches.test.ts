import { describe, expect, it } from 'vitest';

import {
  ESCAPE_HATCH_REGISTRY,
  evaluateEscapeHatches,
  findRuleOfTwoCandidates,
  withScopedEscapeHatches,
  type EscapeHatchEntry,
  type EscapeHatchRegistry,
} from '@src/compiler/escape_hatches';
import {
  assertStrictCompileResult,
  lowerAst,
  parseOnly,
  StrictCompileError,
} from '@src/compiler/lower';
import type { CompileResult, IntermediateUnit } from '@src/compiler/types';

function makeEntry(overrides: Partial<EscapeHatchEntry> = {}): EscapeHatchEntry {
  const corpus = overrides.corpus ?? 'maneuver';
  const unitKey = overrides.unitKey ?? `${corpus}:rain of arrows`;
  return {
    unitKey,
    corpus,
    category: overrides.category ?? 'zone_barrier',
    reasonCode: overrides.reasonCode ?? 'MISSING_HOOK_ZONE_BARRIER',
    rationale: overrides.rationale ?? 'Pending shared engine hook',
    ...(overrides.sourceClause !== undefined ? { sourceClause: overrides.sourceClause } : {}),
  };
}

function makeUnit(overrides: Partial<IntermediateUnit> = {}): IntermediateUnit {
  const corpus = overrides.corpus ?? 'spell';
  return {
    corpus,
    unitKey: overrides.unitKey ?? `${corpus}:sample bolt`,
    name: overrides.name ?? 'Sample Bolt',
    rawText: overrides.rawText ?? 'Deal 1d6 damage.',
    normalizedText: overrides.normalizedText ?? 'deal 1d6 damage.',
  };
}

describe('escape hatches', () => {
  it('holds the immutable Rule-of-Two-clean Stage 5c escape-hatch entries', () => {
    expect(Object.keys(ESCAPE_HATCH_REGISTRY).sort()).toEqual([
      'maneuver:two-weapon rend',
      'spell:delayed fireball',
    ]);
    expect(findRuleOfTwoCandidates(ESCAPE_HATCH_REGISTRY)).toEqual([]);
    expect(Object.isFrozen(ESCAPE_HATCH_REGISTRY)).toBe(true);
  });

  it('keeps entries scoped by full namespaced unitKey', () => {
    const maneuverEntry = makeEntry({ corpus: 'maneuver', unitKey: 'maneuver:rain of arrows' });
    const spellEntry = makeEntry({
      corpus: 'spell',
      unitKey: 'spell:rain of arrows',
      category: 'delayed_damage',
      reasonCode: 'MISSING_HOOK_DELAYED_DMG',
    });
    const registry: EscapeHatchRegistry = {
      [maneuverEntry.unitKey]: maneuverEntry,
      [spellEntry.unitKey]: spellEntry,
    };

    const evaluated = evaluateEscapeHatches(registry, (entry) => ({
      corpus: entry.corpus,
      unitKey: entry.unitKey,
      status: entry.corpus === 'spell' ? 'complete' : 'unsupported_engine_gap',
      diagnostics: [],
    }));

    expect(evaluated).toHaveLength(2);
    expect(evaluated[0].unitKey).toBe('maneuver:rain of arrows');
    expect(evaluated[0].graduationReady).toBe(false);
    expect(evaluated[1].unitKey).toBe('spell:rain of arrows');
    expect(evaluated[1].graduationReady).toBe(true);
  });

  it('rejects bare unnamespaced keys during evaluation', () => {
    const badEntry = makeEntry({ unitKey: 'rain of arrows', corpus: 'maneuver' });
    const badRegistry: EscapeHatchRegistry = { 'rain of arrows': badEntry };

    expect(() =>
      evaluateEscapeHatches(badRegistry, (entry) => ({
        corpus: entry.corpus,
        unitKey: entry.unitKey,
        status: 'complete',
        diagnostics: [],
      })),
    ).toThrow(/namespaced unitKey/);
  });

  it('rejects keys whose corpus prefix mismatches entry.corpus', () => {
    const badEntry = makeEntry({ unitKey: 'spell:rain of arrows', corpus: 'maneuver' });
    const badRegistry: EscapeHatchRegistry = { [badEntry.unitKey]: badEntry };

    expect(() => findRuleOfTwoCandidates(badRegistry)).toThrow(/corpus prefix/);
  });

  it('flags Rule-of-Two candidates with at least two entries per category', () => {
    const entries: EscapeHatchRegistry = {
      'maneuver:first': makeEntry({
        unitKey: 'maneuver:first',
        corpus: 'maneuver',
        category: 'retaliation',
        reasonCode: 'MISSING_HOOK_RETALIATION',
      }),
      'spell:second': makeEntry({
        unitKey: 'spell:second',
        corpus: 'spell',
        category: 'retaliation',
        reasonCode: 'MISSING_HOOK_RETALIATION',
      }),
      'cantrip:solo': makeEntry({
        unitKey: 'cantrip:solo',
        corpus: 'cantrip',
        category: 'heal_wound',
        reasonCode: 'MISSING_HOOK_HEAL_WOUND',
      }),
    };

    const candidates = findRuleOfTwoCandidates(entries);
    expect(candidates).toEqual([
      {
        category: 'retaliation',
        count: 2,
        unitKeys: ['maneuver:first', 'spell:second'],
      },
    ]);
  });

  it('cleans up scoped overrides on normal return without mutating base', () => {
    const base: EscapeHatchRegistry = Object.freeze({
      'spell:existing': makeEntry({ unitKey: 'spell:existing', corpus: 'spell' }),
    });
    const override = makeEntry({ unitKey: 'maneuver:temp', corpus: 'maneuver' });
    let cleaned = false;

    const scopedKeys = withScopedEscapeHatches(
      base,
      [override],
      (scoped) => Object.keys(scoped).sort(),
      () => {
        cleaned = true;
      },
    );

    expect(scopedKeys).toEqual(['maneuver:temp', 'spell:existing']);
    expect(cleaned).toBe(true);
    expect(Object.keys(base)).toEqual(['spell:existing']);
    expect(Object.keys(ESCAPE_HATCH_REGISTRY).sort()).toEqual([
      'maneuver:two-weapon rend',
      'spell:delayed fireball',
    ]);
  });

  it('cleans up scoped overrides when callback throws', () => {
    const override = makeEntry({ unitKey: 'maneuver:thrower', corpus: 'maneuver' });
    let cleaned = false;

    expect(() =>
      withScopedEscapeHatches(
        ESCAPE_HATCH_REGISTRY,
        [override],
        () => {
          throw new Error('boom');
        },
        () => {
          cleaned = true;
        },
      ),
    ).toThrow('boom');

    expect(cleaned).toBe(true);
    expect(Object.keys(ESCAPE_HATCH_REGISTRY).sort()).toEqual([
      'maneuver:two-weapon rend',
      'spell:delayed fireball',
    ]);
  });
});

describe('parse/lower separation and strict gates', () => {
  it('separates parseOnly from lowerAst', () => {
    const unit = makeUnit();
    const parsed = parseOnly(unit, (u) => ({
      corpus: u.corpus,
      unitKey: u.unitKey,
      status: 'complete',
      ast: { kind: 'clause_sequence', clauses: [] },
      diagnostics: [],
    }));
    const lowered = lowerAst(parsed.ast!, unit, (ast, u) => ({
      corpus: u.corpus,
      unitKey: u.unitKey,
      status: 'complete',
      output: { kindCount: ast.kind },
      diagnostics: [],
    }));

    expect(parsed.status).toBe('complete');
    expect(lowered.output).toEqual({ kindCount: 'clause_sequence' });
  });

  it('fails closed when parseOnly claims complete without an AST', () => {
    const unit = makeUnit();
    expect(() =>
      parseOnly(unit, (u) => ({
        corpus: u.corpus,
        unitKey: u.unitKey,
        status: 'complete',
        diagnostics: [],
      })),
    ).toThrow(/without producing an AST/);
  });

  it('fails closed when lowerAst claims complete without output', () => {
    const unit = makeUnit();
    expect(() =>
      lowerAst({ kind: 'clause_sequence', clauses: [] }, unit, (_ast, u) => ({
        corpus: u.corpus,
        unitKey: u.unitKey,
        status: 'complete',
        diagnostics: [],
      })),
    ).toThrow(/without producing an output/);
  });

  it('accepts complete and excluded_non_combat in strict mode', () => {
    const complete: CompileResult = {
      corpus: 'spell',
      unitKey: 'spell:ok',
      status: 'complete',
      diagnostics: [],
    };
    const excluded: CompileResult = {
      corpus: 'ritual',
      unitKey: 'ritual:flavor',
      status: 'excluded_non_combat',
      diagnostics: [],
    };

    expect(assertStrictCompileResult(complete)).toBe(complete);
    expect(assertStrictCompileResult(excluded)).toBe(excluded);
  });

  it('rejects partial in strict mode and allows partial in audit mode', () => {
    const partial: CompileResult = {
      corpus: 'maneuver',
      unitKey: 'maneuver:half',
      status: 'partial',
      diagnostics: [
        {
          corpus: 'maneuver',
          unitKey: 'maneuver:half',
          status: 'partial',
          reasonCode: 'UNPARSED_CLAUSE',
          clauseText: 'unknown trailing text',
        },
      ],
    };

    expect(() => assertStrictCompileResult(partial)).toThrow(StrictCompileError);
    expect(assertStrictCompileResult(partial, { mode: 'audit' })).toBe(partial);
  });

  it('rejects unsupported and unsupported_engine_gap even in audit mode', () => {
    const unsupported: CompileResult = {
      corpus: 'spell',
      unitKey: 'spell:bad',
      status: 'unsupported',
      diagnostics: [],
    };
    const gap: CompileResult = {
      corpus: 'spell',
      unitKey: 'spell:gap',
      status: 'unsupported_engine_gap',
      diagnostics: [
        {
          corpus: 'spell',
          unitKey: 'spell:gap',
          status: 'unsupported_engine_gap',
          reasonCode: 'MISSING_HOOK_DELAYED_DMG',
        },
      ],
    };

    expect(() => assertStrictCompileResult(unsupported, { mode: 'audit' })).toThrow(
      StrictCompileError,
    );
    expect(() => assertStrictCompileResult(gap, { mode: 'audit' })).toThrow(StrictCompileError);
  });
});
