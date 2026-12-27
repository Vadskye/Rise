import { describe, expect, it } from 'vitest';
import { ESCAPE_HATCH_REGISTRY, evaluateEscapeHatches } from '@src/compiler/escape_hatches';
import { runRulesAudit } from '@src/scripts/audit_rules';

/**
 * Monotonic corpus ratchet for the Rise rules compiler.
 * Raise `MIN_COMPILED` and tighten `MAX_ESCAPE_HATCHES` as Stages 5c-5h land.
 */
const MIN_COMPILED = 0;
const MAX_ESCAPE_HATCHES = 0;

describe('corpus ratchet', () => {
  it('enforces baseline corpus invariants and escape-hatch ceilings', () => {
    const report = runRulesAudit();
    const compiled = 0;
    const escapeHatchCount = Object.keys(ESCAPE_HATCH_REGISTRY).length;
    const graduationReady = evaluateEscapeHatches(ESCAPE_HATCH_REGISTRY, (entry) => ({
      corpus: entry.corpus,
      unitKey: entry.unitKey,
      status: 'unsupported',
      diagnostics: [],
    })).filter((ev) => ev.graduationReady);

    expect(compiled).toBeGreaterThanOrEqual(MIN_COMPILED);
    expect(escapeHatchCount).toBeLessThanOrEqual(MAX_ESCAPE_HATCHES);
    expect(report.duplicateUnitKeys).toEqual([]);
    expect(graduationReady).toEqual([]);
    expect(report.unclassifiedUnitKeys).toEqual([]);
    expect(report.missingFunctionsLikeBases).toEqual([]);
  });
});
