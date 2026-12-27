import { describe, expect, it } from 'vitest';
import type { EscapeHatchRegistry } from '@src/compiler/escape_hatches';
import {
  clusterUnparsedClauses,
  detectRuleOfTwoWarnings,
  formatAuditReport,
  runRulesAudit,
} from '@src/scripts/audit_rules';

const auditReport = runRulesAudit();

describe('audit_rules', () => {
  it('matches exact corpus counts across all 6 Rise corpora', () => {
    expect(auditReport.counts).toEqual({
      archetypes: 65,
      archetypeRankAbilities: 459,
      parheadHeaders: 70,
      subparheadHeaders: 8,
      feats: 89,
      featFeatures: 428,
      featEmbeddedAbilities: 32,
      maneuvers: 302,
      cantrips: 21,
      spells: 957,
      rituals: 169,
      materials: 15,
      dragonTypes: 12,
    });
  });

  it('has zero duplicates, zero unclassified units, and zero missing combat functionsLike bases', () => {
    expect(auditReport.duplicateUnitKeys).toEqual([]);
    expect(auditReport.unclassifiedUnitKeys).toEqual([]);
    expect(auditReport.missingFunctionsLikeBases).toEqual([]);
    expect(auditReport.hasFailures).toBe(false);
    // Excluded narrative spells referencing cantrips without abilityType: 'cantrip' stay visible.
    expect(auditReport.excludedFunctionsLikeGaps).toHaveLength(2);
  });

  it('keeps distinct unitKeys for colliding maneuver and spell names', () => {
    const maneuverRain = auditReport.units.find((u) => u.unitKey === 'maneuver:rain of arrows');
    const spellRain = auditReport.units.find((u) => u.unitKey === 'spell:rain of arrows');
    expect(maneuverRain).toBeDefined();
    expect(spellRain).toBeDefined();
    expect(maneuverRain?.corpus).toBe('maneuver');
    expect(spellRain?.corpus).toBe('spell');

    const maneuverShock = auditReport.units.find((u) => u.unitKey === 'maneuver:static shock');
    const spellShock = auditReport.units.find((u) => u.unitKey === 'spell:static shock');
    expect(maneuverShock).toBeDefined();
    expect(spellShock).toBeDefined();
    expect(maneuverShock?.corpus).toBe('maneuver');
    expect(spellShock?.corpus).toBe('spell');
  });

  it('classifies Spellfused Maneuver\\sparkle as 5d and Soulwoven Spell as 5g', () => {
    const spellfused = auditReport.units.find(
      (u) => u.unitKey === 'augment:PactboundWarrior:Spellfused Maneuver',
    );
    expect(spellfused).toBeDefined();
    expect(spellfused?.owner).toBe('5d');

    const soulwoven = auditReport.units.find(
      (u) => u.unitKey === 'augment:ArcaneScholar:Soulwoven Spell',
    );
    expect(soulwoven).toBeDefined();
    expect(soulwoven?.owner).toBe('5g');

    const sphereSpec = auditReport.units.find(
      (u) => u.unitKey === 'augment:ArcaneScholar:Sphere Specialization',
    );
    expect(sphereSpec).toBeDefined();
    expect(sphereSpec?.owner).toBe('5g');
  });

  it('reports unmapped LaTeX macros across corpora', () => {
    expect(auditReport.unmappedMacros.length).toBeGreaterThan(0);
    const damagerankUndefined = auditReport.unmappedMacros.find(
      (m) => m.macro === 'damagerankundefined',
    );
    expect(damagerankUndefined).toBeDefined();
    expect(damagerankUndefined?.count).toBeGreaterThan(0);
  });

  it('clusters normalized clauses deterministically respecting minCount', () => {
    const input = [
      { unitKey: 'spell:alpha', text: 'Deal 2d6 damage to 1 target.' },
      { unitKey: 'spell:beta', text: 'Deal 3d8 damage to 2 target.' },
      { unitKey: 'spell:gamma', text: 'Unique narrative clause.' },
    ];
    const first = clusterUnparsedClauses(input, 2);
    const second = clusterUnparsedClauses(input, 2);
    expect(first).toEqual(second);
    expect(first).toEqual([
      {
        pattern: 'deal <dice> damage to <n> target.',
        count: 2,
        exampleUnitKeys: ['spell:alpha', 'spell:beta'],
      },
    ]);
    expect(clusterUnparsedClauses(input, 3)).toEqual([]);
  });

  it('emits [RULE OF TWO CANDIDATE] warnings when escape-hatch categories repeat', () => {
    const syntheticHatches: EscapeHatchRegistry = {
      'spell:alpha': {
        unitKey: 'spell:alpha',
        corpus: 'spell',
        category: 'delayed_damage',
        reasonCode: 'MISSING_HOOK_DELAYED_DMG',
        rationale: 'Delayed blast test entry 1.',
      },
      'spell:beta': {
        unitKey: 'spell:beta',
        corpus: 'spell',
        category: 'delayed_damage',
        reasonCode: 'MISSING_HOOK_DELAYED_DMG',
        rationale: 'Delayed blast test entry 2.',
      },
      'maneuver:solo': {
        unitKey: 'maneuver:solo',
        corpus: 'maneuver',
        category: 'bespoke_syntax',
        reasonCode: 'BESPOKE_ESCAPE_HATCH',
        rationale: 'Single bespoke entry.',
      },
    };
    const warnings = detectRuleOfTwoWarnings(syntheticHatches);
    expect(warnings).toHaveLength(1);
    expect(warnings[0].message).toContain('[RULE OF TWO CANDIDATE]');
    expect(warnings[0].message).toContain('delayed_damage');
    expect(warnings[0].message).toContain('spell:alpha');
    expect(warnings[0].message).toContain('spell:beta');

    const withWarnings = runRulesAudit({ escapeHatches: syntheticHatches });
    const formatted = formatAuditReport(withWarnings);
    expect(formatted).toContain('[RULE OF TWO CANDIDATE]');
  });
});
