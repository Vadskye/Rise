import { describe, expect, it } from 'vitest';
import type { EscapeHatchRegistry } from '@src/compiler/escape_hatches';
import { runRulesAudit, type ClassifiedUnit } from '@src/scripts/audit_rules';
import {
  collectSixCorpusCoverage,
  formatSixCorpusCoverage,
  type CoverageStatusCounts,
} from '@src/scripts/audit_rules_coverage';

function sumCounts(counts: CoverageStatusCounts): number {
  return (
    counts.complete +
    counts.partial +
    counts.unsupported +
    counts.unsupported_engine_gap +
    counts.excluded_non_combat
  );
}

function makeUnit(
  overrides: Pick<ClassifiedUnit, 'corpus' | 'unitKey' | 'normalizedText'> &
    Partial<Pick<ClassifiedUnit, 'owner' | 'name' | 'rawText' | 'metadata'>>,
): ClassifiedUnit {
  return {
    corpus: overrides.corpus,
    unitKey: overrides.unitKey,
    name: overrides.name ?? overrides.unitKey,
    owner: overrides.owner ?? '5e',
    classificationSource: 'auto',
    reason: 'Synthetic coverage test unit.',
    rawText: overrides.rawText ?? overrides.normalizedText,
    normalizedText: overrides.normalizedText,
    ...(overrides.metadata !== undefined ? { metadata: overrides.metadata } : {}),
  };
}

describe('audit_rules_coverage', () => {
  it('emits all 8 CorpusKind rows and satisfies the partition invariant on the full corpus', () => {
    const auditReport = runRulesAudit();
    const coverage = collectSixCorpusCoverage(auditReport.units);

    expect(coverage.rows.map((r) => r.corpus)).toEqual([
      'archetype',
      'augment',
      'feat_feature',
      'maneuver',
      'cantrip',
      'spell',
      'ritual',
      'material',
    ]);

    for (const row of coverage.rows) {
      expect(sumCounts(row.counts)).toBe(row.total);
      expect(row.combatRelevant).toBe(row.total - row.counts.excluded_non_combat);
      expect(row.combatCompletePct).toBeCloseTo(
        (row.counts.complete / Math.max(1, row.combatRelevant)) * 100,
        5,
      );
      expect(row.totalCompletePct).toBeCloseTo(
        (row.counts.complete / Math.max(1, row.total)) * 100,
        5,
      );
    }

    expect(sumCounts(coverage.totals.counts)).toBe(coverage.totals.total);
    expect(coverage.totals.total).toBe(auditReport.units.length);
    expect(coverage.totals.combatRelevant).toBe(
      coverage.totals.total - coverage.totals.counts.excluded_non_combat,
    );

    const ritualRow = coverage.rows.find((r) => r.corpus === 'ritual');
    expect(ritualRow?.total).toBe(169);
    expect(ritualRow?.combatRelevant).toBe(0);
    expect(ritualRow?.counts.excluded_non_combat).toBe(169);
    expect(ritualRow?.combatCompletePct).toBe(0);
    expect(ritualRow?.totalCompletePct).toBe(0);

    const materialRow = coverage.rows.find((r) => r.corpus === 'material');
    expect(materialRow?.total).toBe(15);
    expect(materialRow?.counts.complete).toBe(15);
    expect(materialRow?.combatCompletePct).toBe(100);
    expect(materialRow?.totalCompletePct).toBe(100);

    expect(coverage.topBlockers.length).toBeLessThanOrEqual(25);
    for (let i = 1; i < coverage.topBlockers.length; i++) {
      expect(coverage.topBlockers[i - 1].count).toBeGreaterThanOrEqual(
        coverage.topBlockers[i].count,
      );
    }
  });

  it('tracks percentages, escape hatches, graduation readiness, and ranked topBlockers on synthetic units', () => {
    const units: ClassifiedUnit[] = [
      // Complete maneuver (also registered as a synthetic escape hatch -> graduationReady)
      makeUnit({
        corpus: 'maneuver',
        unitKey: 'maneuver:graduating strike',
        name: 'Graduating Strike',
        normalizedText: 'Make a strike with a +1 accuracy bonus.',
      }),
      // Duplicate unparsed failure in maneuver (2x)
      makeUnit({
        corpus: 'maneuver',
        unitKey: 'maneuver:duck alpha',
        name: 'Duck Alpha',
        normalizedText: 'Summon 2 ducks of destiny.',
      }),
      makeUnit({
        corpus: 'maneuver',
        unitKey: 'maneuver:duck beta',
        name: 'Duck Beta',
        normalizedText: 'Summon 3 ducks of destiny.',
      }),
      // Unique unparsed failure in spell (1x)
      makeUnit({
        corpus: 'spell',
        unitKey: 'spell:spoon tempest',
        name: 'Spoon Tempest',
        normalizedText: 'Conjure a swirling tempest of porcelain spoons.',
      }),
      // Excluded non-combat spell
      makeUnit({
        corpus: 'spell',
        unitKey: 'spell:excluded note',
        owner: 'excluded_non_combat',
        normalizedText: 'Summon 9 ducks of destiny.',
      }),
      // Real material unit requiring dragonType
      makeUnit({
        corpus: 'material',
        unitKey: 'material:dragonfang',
        name: 'Dragonfang',
        normalizedText: 'Forged from dragon teeth.',
      }),
    ];

    const syntheticHatches: EscapeHatchRegistry = {
      'maneuver:graduating strike': {
        unitKey: 'maneuver:graduating strike',
        corpus: 'maneuver',
        category: 'bespoke_syntax',
        reasonCode: 'BESPOKE_ESCAPE_HATCH',
        rationale: 'Synthetic hatch that now compiles cleanly.',
      },
    };

    const report = collectSixCorpusCoverage(units, {
      escapeHatches: syntheticHatches,
      limit: 1,
    });

    const maneuverRow = report.rows.find((r) => r.corpus === 'maneuver')!;
    expect(maneuverRow.total).toBe(3);
    expect(maneuverRow.combatRelevant).toBe(3);
    expect(maneuverRow.counts.complete).toBe(1);
    expect(maneuverRow.counts.unsupported).toBe(2);
    expect(maneuverRow.combatCompletePct).toBeCloseTo((1 / 3) * 100, 5);
    expect(maneuverRow.totalCompletePct).toBeCloseTo((1 / 3) * 100, 5);
    expect(maneuverRow.graduationReadyCount).toBe(1);

    const spellRow = report.rows.find((r) => r.corpus === 'spell')!;
    expect(spellRow.total).toBe(2);
    expect(spellRow.combatRelevant).toBe(1);
    expect(spellRow.counts.excluded_non_combat).toBe(1);
    expect(spellRow.counts.unsupported).toBe(1);

    const materialRow = report.rows.find((r) => r.corpus === 'material')!;
    expect(materialRow.counts.complete).toBe(1);

    expect(report.topBlockers).toHaveLength(1);
    expect(report.topBlockers[0]).toMatchObject({
      corpus: 'maneuver',
      reasonCode: 'UNPARSED_CLAUSE',
      clauseText: 'summon <n> ducks of destiny.',
      count: 2,
      exampleUnitKeys: ['maneuver:duck alpha', 'maneuver:duck beta'],
    });

    const formatted = formatSixCorpusCoverage(report);
    expect(formatted).toContain('=== Rise 6-Corpus Coverage Audit ===');
    expect(formatted).toContain('maneuver');
    expect(formatted).toContain('TOTAL');
    expect(formatted).toContain('Top Blockers (shown=1):');
    expect(formatted).toContain('2x [maneuver] UNPARSED_CLAUSE: summon <n> ducks of destiny.');

    expect(() => collectSixCorpusCoverage(units, { limit: 0 })).toThrow(/Invalid --limit value/);
  });
});
