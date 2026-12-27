import { describe, expect, it } from 'vitest';
import type { EscapeHatchRegistry } from '@src/compiler/escape_hatches';
import {
  clusterUnparsedClauses,
  detectRuleOfTwoWarnings,
  filterUnits,
  formatAuditReport,
  parseAuditCliArgs,
  runRulesAudit,
  type ClassifiedUnit,
} from '@src/scripts/audit_rules';
import {
  collectUnparsedAbilityUnits,
  formatUnparsedAuditReport,
  type UnparsedAuditSummary,
} from '@src/scripts/audit_rules_unparsed';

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

  it('parses CLI filter flags and rejects missing or unknown arguments', () => {
    expect(parseAuditCliArgs([])).toEqual({
      clusterUnparsed: false,
      minCount: 2,
      json: false,
      unparsed: false,
      limit: 40,
    });
    expect(
      parseAuditCliArgs([
        '--cluster-unparsed',
        '--min-count',
        '3',
        '--json',
        '--corpus',
        'maneuver',
        '--build',
        'stock_fighter_11',
        '--unit',
        'maneuver:heartpiercer',
      ]),
    ).toEqual({
      clusterUnparsed: true,
      minCount: 3,
      json: true,
      unparsed: false,
      limit: 40,
      corpus: 'maneuver',
      build: 'stock_fighter_11',
      unit: 'maneuver:heartpiercer',
    });

    expect(parseAuditCliArgs(['--unparsed'])).toEqual({
      clusterUnparsed: false,
      minCount: 2,
      json: false,
      unparsed: true,
      limit: 40,
    });
    expect(parseAuditCliArgs(['--filter', 'foo', '--unparsed', '--limit', '15'])).toEqual({
      clusterUnparsed: false,
      minCount: 2,
      json: false,
      unparsed: true,
      filter: 'foo',
      limit: 15,
    });

    expect(() => parseAuditCliArgs(['--corpus'])).toThrow(/Missing value for --corpus/);
    expect(() => parseAuditCliArgs(['--corpus', 'bogus'])).toThrow(/Invalid --corpus value/);
    expect(() => parseAuditCliArgs(['--build'])).toThrow(/Missing value for --build/);
    expect(() => parseAuditCliArgs(['--unit', '--json'])).toThrow(/Missing value for --unit/);
    expect(() => parseAuditCliArgs(['--min-count', '0'])).toThrow(/Invalid --min-count value/);
    expect(() => parseAuditCliArgs(['--min-count', '2x'])).toThrow(/Invalid --min-count value/);
    expect(() => parseAuditCliArgs(['--unparsed', '--filter'])).toThrow(
      /Missing value for --filter/,
    );
    expect(() => parseAuditCliArgs(['--unparsed', '--filter', ''])).toThrow(
      /Missing value for --filter/,
    );
    expect(() => parseAuditCliArgs(['--unparsed', '--filter', '--json'])).toThrow(
      /Missing value for --filter/,
    );
    expect(() => parseAuditCliArgs(['--unparsed', '--filter', '[unclosed'])).toThrow(
      /Invalid --filter regex/,
    );
    expect(() => parseAuditCliArgs(['--unparsed', '--limit'])).toThrow(/Invalid --limit value/);
    expect(() => parseAuditCliArgs(['--unparsed', '--limit', '0'])).toThrow(
      /Invalid --limit value/,
    );
    expect(() => parseAuditCliArgs(['--unparsed', '--limit', '5x'])).toThrow(
      /Invalid --limit value/,
    );
    expect(() => parseAuditCliArgs(['--filter', 'foo'])).toThrow(
      /--filter and --limit require --unparsed/,
    );
    expect(() => parseAuditCliArgs(['--limit', '40'])).toThrow(
      /--filter and --limit require --unparsed/,
    );
    expect(() => parseAuditCliArgs(['--unknown'])).toThrow(/Unknown CLI argument/);
  });

  it('filters units by --corpus, --build, and --unit', () => {
    const cantrips = filterUnits(auditReport.units, { corpus: 'cantrip' });
    expect(cantrips).toHaveLength(21);
    expect(cantrips.every((u) => u.corpus === 'cantrip')).toBe(true);

    const fighterByName = filterUnits(auditReport.units, { buildName: 'stock_fighter_11' });
    const fighterByFile = filterUnits(auditReport.units, { buildName: 'stock_fighter_11.json' });
    expect(fighterByName.map((u) => u.unitKey)).toEqual(fighterByFile.map((u) => u.unitKey));
    expect(fighterByName.length).toBeGreaterThan(0);

    const fighterKeys = new Set(fighterByName.map((u) => u.unitKey));
    expect(fighterKeys.has('maneuver:steady slam')).toBe(true);
    expect(fighterKeys.has('maneuver:heartpiercer')).toBe(true);
    expect(fighterKeys.has('maneuver:desperate pierce')).toBe(true);
    expect(fighterKeys.has('maneuver:pure precision')).toBe(true);
    expect(fighterKeys.has('spell:fireball')).toBe(false);

    // Every archetype unit in stock_fighter_11 must be an active build archetype within its rank.
    const fighterArchUnits = fighterByName.filter((u) => u.corpus === 'archetype');
    expect(fighterArchUnits.length).toBeGreaterThan(0);
    for (const u of fighterArchUnits) {
      const match = u.unitKey.match(/^archetype:([^:]+):(\d+):/);
      expect(match).not.toBeNull();
      const arch = match?.[1] ?? '';
      const rank = Number.parseInt(match?.[2] ?? '99', 10);
      const maxRank =
        arch === 'CombatDiscipline'
          ? 3
          : arch === 'MartialMastery' || arch === 'EquipmentTraining'
            ? 4
            : -1;
      expect(rank).toBeLessThanOrEqual(maxRank);
    }

    // Feat names containing colons (e.g. "Sphere Focus: Pyromancy") stay scoped to level <= 11.
    const casterUnits = filterUnits(auditReport.units, {
      buildName: 'outlier_buff_stacking_caster',
    });
    const pyroFeats = casterUnits.filter(
      (u) => u.corpus === 'feat_feature' && u.unitKey.includes('Sphere Focus: Pyromancy'),
    );
    expect(pyroFeats.length).toBeGreaterThan(0);
    for (const f of pyroFeats) {
      const match = f.unitKey.match(/^feat_feature:(.+):(\d+|none):(\d+)$/);
      expect(match?.[1]).toBe('Sphere Focus: Pyromancy');
      if (match && match[2] !== 'none') {
        expect(Number.parseInt(match[2], 10)).toBeLessThanOrEqual(11);
      }
    }

    expect(() => filterUnits(auditReport.units, { buildName: 'does_not_exist' })).toThrow(
      /Build file not found/,
    );

    const heartpiercerReport = runRulesAudit({ unitKey: 'maneuver:heartpiercer' });
    expect(heartpiercerReport.units.map((u) => u.unitKey)).toEqual(['maneuver:heartpiercer']);
    expect(heartpiercerReport.units[0].normalizedText.length).toBeGreaterThan(0);
    expect(heartpiercerReport.hasFailures).toBe(false);

    const formattedSingle = formatAuditReport(heartpiercerReport);
    expect(formattedSingle).toContain('Filters: unit=maneuver:heartpiercer (1 matching units)');
    expect(formattedSingle).toContain('[maneuver:heartpiercer]');

    expect(filterUnits(auditReport.units, { unitKey: 'maneuver:not-real' })).toEqual([]);
  });

  it('collects, filters, and truncates unparsed active ability units', () => {
    const makeUnit = (
      overrides: Pick<ClassifiedUnit, 'corpus' | 'unitKey' | 'normalizedText'> &
        Partial<Pick<ClassifiedUnit, 'owner' | 'name'>>,
    ): ClassifiedUnit => ({
      corpus: overrides.corpus,
      unitKey: overrides.unitKey,
      name: overrides.name ?? overrides.unitKey,
      owner: overrides.owner ?? '5e',
      classificationSource: 'auto',
      reason: 'Synthetic test unit.',
      rawText: overrides.normalizedText,
      normalizedText: overrides.normalizedText,
    });

    const units: ClassifiedUnit[] = [
      makeUnit({
        corpus: 'maneuver',
        unitKey: 'maneuver:passing strike',
        normalizedText: 'Make a strike with a +1 accuracy bonus.',
      }),
      makeUnit({
        corpus: 'maneuver',
        unitKey: 'maneuver:duck alpha',
        normalizedText: 'Summon a flock of metaphysical ducks.',
      }),
      makeUnit({
        corpus: 'spell',
        unitKey: 'spell:banana beta',
        normalizedText: 'Conjure a swirling tempest of porcelain spoons.',
      }),
      makeUnit({
        corpus: 'cantrip',
        unitKey: 'cantrip:gamma',
        normalizedText: 'Summon another goose of radiant cheese.',
      }),
      makeUnit({
        corpus: 'spell',
        unitKey: 'spell:excluded narrative',
        owner: 'excluded_non_combat',
        normalizedText: 'Summon a flock of metaphysical ducks.',
      }),
      makeUnit({
        corpus: 'archetype',
        unitKey: 'archetype:Test:1:Ignored',
        normalizedText: 'Summon a flock of metaphysical ducks.',
      }),
    ];

    const all = collectUnparsedAbilityUnits(units);
    expect(all.totalChecked).toBe(4);
    expect(all.totalParsed).toBe(1);
    expect(all.totalFailed).toBe(3);
    expect(all.matchingFailed).toBe(3);
    expect(all.shown).toBe(3);
    expect(all.truncated).toBe(0);
    expect(all.entries.map((e) => e.unitKey)).toEqual([
      'maneuver:duck alpha',
      'spell:banana beta',
      'cantrip:gamma',
    ]);

    const byKey = collectUnparsedAbilityUnits(units, { filter: 'BANANA' });
    expect(byKey.totalChecked).toBe(4);
    expect(byKey.totalFailed).toBe(3);
    expect(byKey.matchingFailed).toBe(1);
    expect(byKey.entries.map((e) => e.unitKey)).toEqual(['spell:banana beta']);

    const byClause = collectUnparsedAbilityUnits(units, { filter: 'metaphysical ducks' });
    expect(byClause.matchingFailed).toBe(1);
    expect(byClause.entries.map((e) => e.unitKey)).toEqual(['maneuver:duck alpha']);

    const truncated = collectUnparsedAbilityUnits(units, { limit: 2 });
    expect(truncated.matchingFailed).toBe(3);
    expect(truncated.shown).toBe(2);
    expect(truncated.truncated).toBe(1);
    expect(truncated.entries.map((e) => e.unitKey)).toEqual([
      'maneuver:duck alpha',
      'spell:banana beta',
    ]);

    const empty = collectUnparsedAbilityUnits([]);
    expect(empty).toEqual({
      totalChecked: 0,
      totalParsed: 0,
      totalFailed: 0,
      matchingFailed: 0,
      shown: 0,
      truncated: 0,
      entries: [],
    });
    expect(() => collectUnparsedAbilityUnits(units, { limit: 0 })).toThrow(/Invalid --limit value/);
  });

  it('formats unparsed audit summary header and truncation footer', () => {
    const summary: UnparsedAuditSummary = {
      totalChecked: 10,
      totalParsed: 6,
      totalFailed: 4,
      matchingFailed: 3,
      shown: 1,
      truncated: 2,
      entries: [
        {
          unitKey: 'maneuver:duck alpha',
          corpus: 'maneuver',
          unparsedClauses: ['Summon a flock of metaphysical ducks.'],
          message: 'Unparsed clause.',
        },
      ],
    };

    const output = formatUnparsedAuditReport(summary);
    expect(output).toContain('Unparsed Ability Units: 4/10 failed (6 parsed)');
    expect(output).toContain('Showing 1 of 3 matching failed units (4 total failed).');
    expect(output).toContain(
      '- [maneuver:duck alpha] (maneuver): Summon a flock of metaphysical ducks.',
    );
    expect(output.trimEnd().endsWith('... and 2 more')).toBe(true);
  });
});
