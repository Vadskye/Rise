import { describe, expect, it } from 'vitest';
import type { EscapeHatchRegistry } from '@src/compiler/escape_hatches';
import {
  clusterUnparsedClauses,
  detectRuleOfTwoWarnings,
  filterUnits,
  formatAuditReport,
  formatCompactAuditSummary,
  parseAuditCliArgs,
  runRulesAudit,
  type ClassifiedUnit,
} from '@src/scripts/audit_rules';
import {
  collectActiveAbilityStats,
  formatActiveAbilityStats,
} from '@src/scripts/audit_rules_stats';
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
      archetypeRankAbilities: 456,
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
    expect(auditReport.excludedFunctionsLikeGaps).toHaveLength(0);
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

  it('reports zero unmapped LaTeX macros across corpora', () => {
    expect(auditReport.unmappedMacros).toEqual([]);
    const damagerankUndefined = auditReport.unmappedMacros.find(
      (m) => m.macro === 'damagerankundefined',
    );
    expect(damagerankUndefined).toBeUndefined();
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
      stats: false,
      summary: false,
      coverage: false,
      cluster: false,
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
        'stock/fighter_11',
        '--unit',
        'maneuver:heartpiercer',
      ]),
    ).toEqual({
      clusterUnparsed: true,
      minCount: 3,
      json: true,
      unparsed: false,
      stats: false,
      summary: false,
      coverage: false,
      cluster: false,
      limit: 40,
      corpus: 'maneuver',
      build: 'stock/fighter_11',
      unit: 'maneuver:heartpiercer',
    });

    expect(parseAuditCliArgs(['--unparsed'])).toEqual({
      clusterUnparsed: false,
      minCount: 2,
      json: false,
      unparsed: true,
      stats: false,
      summary: false,
      coverage: false,
      cluster: false,
      limit: 40,
    });
    expect(parseAuditCliArgs(['--stats'])).toEqual({
      clusterUnparsed: false,
      minCount: 2,
      json: false,
      unparsed: false,
      stats: true,
      summary: false,
      coverage: false,
      cluster: false,
      limit: 40,
    });
    expect(parseAuditCliArgs(['--summary'])).toEqual({
      clusterUnparsed: false,
      minCount: 2,
      json: false,
      unparsed: false,
      stats: false,
      summary: true,
      coverage: false,
      cluster: false,
      limit: 40,
    });
    expect(parseAuditCliArgs(['--coverage'])).toEqual({
      clusterUnparsed: false,
      minCount: 2,
      json: false,
      unparsed: false,
      stats: false,
      summary: false,
      coverage: true,
      cluster: false,
      limit: 40,
    });
    expect(parseAuditCliArgs(['--coverage', '--limit', '10'])).toEqual({
      clusterUnparsed: false,
      minCount: 2,
      json: false,
      unparsed: false,
      stats: false,
      summary: false,
      coverage: true,
      cluster: false,
      limit: 10,
    });
    expect(parseAuditCliArgs(['--filter', 'foo', '--unparsed', '--limit', '15'])).toEqual({
      clusterUnparsed: false,
      minCount: 2,
      json: false,
      unparsed: true,
      stats: false,
      summary: false,
      coverage: false,
      cluster: false,
      filter: 'foo',
      limit: 15,
    });
    expect(
      parseAuditCliArgs([
        '--unparsed',
        '--terms',
        ' Wall , , BARRIER ',
        '--cluster',
        '--min-count',
        '4',
        '--out',
        'tmp/audit.json',
      ]),
    ).toEqual({
      clusterUnparsed: false,
      minCount: 4,
      json: false,
      unparsed: true,
      stats: false,
      summary: false,
      coverage: false,
      cluster: true,
      terms: ['wall', 'barrier'],
      out: 'tmp/audit.json',
      limit: 40,
    });
    expect(parseAuditCliArgs(['--unparsed', '--names', ' Foo , , spell:BAR '])).toEqual({
      clusterUnparsed: false,
      minCount: 2,
      json: false,
      unparsed: true,
      stats: false,
      summary: false,
      coverage: false,
      cluster: false,
      names: ['foo', 'spell:bar'],
      limit: 40,
    });
    expect(parseAuditCliArgs(['--out', 'tmp/default.txt'])).toEqual({
      clusterUnparsed: false,
      minCount: 2,
      json: false,
      unparsed: false,
      stats: false,
      summary: false,
      coverage: false,
      cluster: false,
      out: 'tmp/default.txt',
      limit: 40,
    });
    expect(parseAuditCliArgs(['--json', '--out', 'tmp/report.json']).out).toBe('tmp/report.json');
    expect(parseAuditCliArgs(['--cluster-unparsed', '--out', 'tmp/clusters.txt']).out).toBe(
      'tmp/clusters.txt',
    );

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
      /--filter, --terms, --limit, and --cluster require --unparsed/,
    );
    expect(() => parseAuditCliArgs(['--terms', 'foo'])).toThrow(
      /--filter, --terms, --limit, and --cluster require --unparsed/,
    );
    expect(() => parseAuditCliArgs(['--cluster'])).toThrow(
      /--filter, --terms, --limit, and --cluster require --unparsed/,
    );
    expect(() => parseAuditCliArgs(['--limit', '40'])).toThrow(
      /--filter, --terms, --limit, and --cluster require --unparsed/,
    );
    expect(() => parseAuditCliArgs(['--unparsed', '--filter', 'foo', '--terms', 'bar'])).toThrow(
      /--filter and --terms are mutually exclusive/,
    );
    expect(() => parseAuditCliArgs(['--unparsed', '--terms'])).toThrow(/Missing value for --terms/);
    expect(() => parseAuditCliArgs(['--unparsed', '--terms', ''])).toThrow(
      /Missing value for --terms/,
    );
    expect(() => parseAuditCliArgs(['--unparsed', '--terms', '--json'])).toThrow(
      /Missing value for --terms/,
    );
    expect(() => parseAuditCliArgs(['--unparsed', '--terms', '   '])).toThrow(
      'Invalid --terms value: "   ". Expected at least one non-empty term.',
    );
    expect(() => parseAuditCliArgs(['--unparsed', '--terms', ' , , '])).toThrow(
      /Invalid --terms value: " , , "\. Expected at least one non-empty term\./,
    );
    expect(() => parseAuditCliArgs(['--stats', '--unparsed'])).toThrow(
      /--stats and --unparsed are mutually exclusive/,
    );
    expect(() => parseAuditCliArgs(['--stats', '--summary'])).toThrow(
      /--stats and --summary are mutually exclusive/,
    );
    expect(() => parseAuditCliArgs(['--summary', '--unparsed'])).toThrow(
      /--summary and --unparsed are mutually exclusive/,
    );
    expect(() => parseAuditCliArgs(['--coverage', '--stats'])).toThrow(
      /--coverage and --stats are mutually exclusive/,
    );
    expect(() => parseAuditCliArgs(['--coverage', '--summary'])).toThrow(
      /--coverage and --summary are mutually exclusive/,
    );
    expect(() => parseAuditCliArgs(['--coverage', '--unparsed'])).toThrow(
      /--coverage and --unparsed are mutually exclusive/,
    );
    expect(() => parseAuditCliArgs(['--names', 'foo'])).toThrow(/--names requires --unparsed\./);
    expect(() => parseAuditCliArgs(['--unparsed', '--names', 'foo', '--filter', 'bar'])).toThrow(
      /--names cannot be combined with --filter or --terms\./,
    );
    expect(() => parseAuditCliArgs(['--unparsed', '--names', 'foo', '--terms', 'bar'])).toThrow(
      /--names cannot be combined with --filter or --terms\./,
    );
    expect(() => parseAuditCliArgs(['--unparsed', '--names'])).toThrow(/Missing value for --names/);
    expect(() => parseAuditCliArgs(['--unparsed', '--names', ' , , '])).toThrow(
      /Invalid --names value: " , , "\. Expected at least one non-empty name\./,
    );
    expect(() => parseAuditCliArgs(['--out'])).toThrow(/Missing value for --out/);
    expect(() => parseAuditCliArgs(['--out', ''])).toThrow(/Missing value for --out/);
    expect(() => parseAuditCliArgs(['--out', '   '])).toThrow(/Missing value for --out/);
    expect(() => parseAuditCliArgs(['--out', '--json'])).toThrow(/Missing value for --out/);
    expect(() => parseAuditCliArgs(['--unknown'])).toThrow(/Unknown CLI argument/);
  });

  it('filters units by --corpus, --build, and --unit', () => {
    const cantrips = filterUnits(auditReport.units, { corpus: 'cantrip' });
    expect(cantrips).toHaveLength(21);
    expect(cantrips.every((u) => u.corpus === 'cantrip')).toBe(true);

    const fighterByName = filterUnits(auditReport.units, { buildName: 'stock/fighter_11' });
    const fighterByFile = filterUnits(auditReport.units, { buildName: 'stock/fighter_11.json' });
    expect(fighterByName.map((u) => u.unitKey)).toEqual(fighterByFile.map((u) => u.unitKey));
    expect(fighterByName.length).toBeGreaterThan(0);

    const fighterKeys = new Set(fighterByName.map((u) => u.unitKey));
    expect(fighterKeys.has('maneuver:steady slam')).toBe(true);
    expect(fighterKeys.has('maneuver:heartpiercer')).toBe(true);
    expect(fighterKeys.has('maneuver:desperate pierce')).toBe(true);
    expect(fighterKeys.has('maneuver:pure precision')).toBe(true);
    expect(fighterKeys.has('spell:fireball')).toBe(false);

    // Every archetype unit in stock/fighter_11 must be an active build archetype within its rank.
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
      buildName: 'outliers/buff_stacking_caster',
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
    expect('clusters' in empty).toBe(false);
    expect(() => collectUnparsedAbilityUnits(units, { limit: 0 })).toThrow(/Invalid --limit value/);
    expect(() => collectUnparsedAbilityUnits(units, { minCount: 0 })).toThrow(
      /Invalid --min-count value/,
    );
    expect(() => collectUnparsedAbilityUnits(units, { minCount: 1.5 })).toThrow(
      /Invalid --min-count value/,
    );
    expect(() => collectUnparsedAbilityUnits(units, { filter: 'foo', terms: ['bar'] })).toThrow(
      /--filter and --terms are mutually exclusive/,
    );
    expect(() => collectUnparsedAbilityUnits(units, { terms: [] })).toThrow(
      /Invalid --terms value: expected at least one non-empty term\./,
    );
    expect(() => collectUnparsedAbilityUnits(units, { terms: ['  ', ''] })).toThrow(
      /Invalid --terms value: expected at least one non-empty term\./,
    );

    const byTerms = collectUnparsedAbilityUnits(units, { terms: [' BANANA ', 'cheese'] });
    expect(byTerms.matchingFailed).toBe(2);
    expect(byTerms.entries.map((e) => e.unitKey)).toEqual(['spell:banana beta', 'cantrip:gamma']);
    expect('clusters' in byTerms).toBe(false);

    const clusterUnits: ClassifiedUnit[] = [
      makeUnit({
        corpus: 'spell',
        unitKey: 'spell:wall alpha',
        normalizedText: 'Conjure a metaphysical wall of 10 feet.',
      }),
      makeUnit({
        corpus: 'spell',
        unitKey: 'spell:wall beta',
        normalizedText: 'Conjure a metaphysical wall of 20 feet.',
      }),
      makeUnit({
        corpus: 'spell',
        unitKey: 'spell:other',
        normalizedText: 'Conjure a porcelain teacup.',
      }),
    ];
    const clustered = collectUnparsedAbilityUnits(clusterUnits, {
      terms: ['wall'],
      cluster: true,
      limit: 1,
    });
    expect(clustered.matchingFailed).toBe(2);
    expect(clustered.shown).toBe(1);
    expect(clustered.truncated).toBe(1);
    expect(clustered.clusters).toEqual([
      {
        pattern: 'conjure a metaphysical wall of <n> feet.',
        count: 2,
        exampleUnitKeys: ['spell:wall alpha', 'spell:wall beta'],
      },
    ]);

    const clusteredHighMin = collectUnparsedAbilityUnits(clusterUnits, {
      terms: ['wall'],
      cluster: true,
      minCount: 3,
    });
    expect(clusteredHighMin.clusters).toEqual([]);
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
    expect(output).not.toContain('Clusters (total=');

    const withClusters = formatUnparsedAuditReport({
      ...summary,
      clusters: [
        {
          pattern: 'summon a flock of metaphysical ducks.',
          count: 3,
          exampleUnitKeys: ['maneuver:duck alpha', 'spell:duck beta'],
        },
      ],
    });
    expect(withClusters).toContain(
      '\n\nClusters (total=1):\n  3x summon a flock of metaphysical ducks. (e.g. maneuver:duck alpha, spell:duck beta)',
    );

    const withZeroClusters = formatUnparsedAuditReport({ ...summary, clusters: [] });
    expect(withZeroClusters).toContain('\n\nClusters (total=0):');
  });

  it('filters unparsed ability units by --names (unitKey, bare key, bare name, case-insensitive)', () => {
    const makeUnit = (
      overrides: Pick<ClassifiedUnit, 'corpus' | 'unitKey' | 'name' | 'normalizedText'>,
    ): ClassifiedUnit => ({
      ...overrides,
      owner: '5e',
      classificationSource: 'auto',
      reason: 'Synthetic test unit.',
      rawText: overrides.normalizedText,
    });

    const units: ClassifiedUnit[] = [
      makeUnit({
        corpus: 'maneuver',
        unitKey: 'maneuver:shared strike',
        name: 'Shared Strike',
        normalizedText: 'Summon a flock of metaphysical ducks.',
      }),
      makeUnit({
        corpus: 'spell',
        unitKey: 'spell:shared strike',
        name: 'Shared Strike',
        normalizedText: 'Summon a flock of metaphysical ducks.',
      }),
      makeUnit({
        corpus: 'cantrip',
        unitKey: 'cantrip:display-key',
        name: 'Fancy Display Name',
        normalizedText: 'Conjure a porcelain teacup.',
      }),
      makeUnit({
        corpus: 'spell',
        unitKey: 'spell:other',
        name: 'Other',
        normalizedText: 'Conjure a porcelain teacup.',
      }),
    ];

    expect(
      collectUnparsedAbilityUnits(units, { names: ['SPELL:SHARED STRIKE'] }).entries.map(
        (e) => e.unitKey,
      ),
    ).toEqual(['spell:shared strike']);
    expect(
      collectUnparsedAbilityUnits(units, { names: ['shared strike'] }).entries.map(
        (e) => e.unitKey,
      ),
    ).toEqual(['maneuver:shared strike', 'spell:shared strike']);
    expect(
      collectUnparsedAbilityUnits(units, { names: ['  display-key '] }).entries.map(
        (e) => e.unitKey,
      ),
    ).toEqual(['cantrip:display-key']);
    expect(
      collectUnparsedAbilityUnits(units, { names: ['fancy display name'] }).entries.map(
        (e) => e.unitKey,
      ),
    ).toEqual(['cantrip:display-key']);

    expect(() => collectUnparsedAbilityUnits(units, { names: ['other'], filter: 'other' })).toThrow(
      /--names cannot be combined with --filter or --terms\./,
    );
    expect(() =>
      collectUnparsedAbilityUnits(units, { names: ['other'], terms: ['other'] }),
    ).toThrow(/--names cannot be combined with --filter or --terms\./);
    expect(() => collectUnparsedAbilityUnits(units, { names: [] })).toThrow(
      /Invalid --names value: expected at least one non-empty name\./,
    );
    expect(() => collectUnparsedAbilityUnits(units, { names: ['  ', ''] })).toThrow(
      /Invalid --names value: expected at least one non-empty name\./,
    );
  });

  it('collects mutually exclusive lowering stats and failure sub-counters', () => {
    const makeUnit = (
      overrides: Pick<ClassifiedUnit, 'corpus' | 'unitKey' | 'normalizedText'> &
        Partial<Pick<ClassifiedUnit, 'rawText' | 'owner' | 'metadata' | 'name'>>,
    ): ClassifiedUnit => ({
      corpus: overrides.corpus,
      unitKey: overrides.unitKey,
      name: overrides.name ?? overrides.unitKey,
      owner: overrides.owner ?? '5e',
      classificationSource: 'auto',
      reason: 'Synthetic test unit.',
      rawText: overrides.rawText ?? overrides.normalizedText,
      normalizedText: overrides.normalizedText,
      ...(overrides.metadata !== undefined ? { metadata: overrides.metadata } : {}),
    });

    const units: ClassifiedUnit[] = [
      // complete
      makeUnit({
        corpus: 'maneuver',
        unitKey: 'maneuver:complete strike',
        normalizedText: 'Make a strike with a +1 accuracy bonus.',
      }),
      // second complete spell (delayed fireball graduated in Part 2; ESCAPE_HATCH_REGISTRY is empty)
      makeUnit({
        corpus: 'spell',
        unitKey: 'spell:sample strike',
        normalizedText: 'Make a strike with a +1 accuracy bonus.',
      }),
      // unsupportedEngineGap (fallback domain in action_lower.ts)
      makeUnit({
        corpus: 'cantrip',
        unitKey: 'cantrip:feather fall',
        normalizedText: '.',
      }),
      // unsupportedUnparsedClause (parses ok with no meaningful tokens, no attack/buff/domain)
      makeUnit({
        corpus: 'spell',
        unitKey: 'spell:empty parsed clause',
        normalizedText: '.',
      }),
      // latexListTokenFailures via unparsedClauses containing \begin
      makeUnit({
        corpus: 'spell',
        unitKey: 'spell:list failure',
        normalizedText: 'Summon \\begin{itemize} ducks.',
      }),
      // latexListTokenFailures via unparsedClauses: [''] fallback to unit.rawText
      makeUnit({
        corpus: 'spell',
        unitKey: 'spell:empty fallback list',
        rawText: '\\begin{itemize}\\item item\\end{itemize}',
        normalizedText: '',
      }),
      // basePassedFunctionsLikeDeltaFailures
      makeUnit({
        corpus: 'maneuver',
        unitKey: 'maneuver:delta failure',
        normalizedText: 'Ignored when base metadata present.',
        metadata: {
          functionsLikeBase: 'maneuver:complete strike',
          baseNormalizedText: 'Make a strike with a +1 accuracy bonus.',
          exceptThatChain: ['Unrecognized metaphysical duck delta.'],
        },
      }),
      // excluded_non_combat ignored
      makeUnit({
        corpus: 'spell',
        unitKey: 'spell:excluded',
        owner: 'excluded_non_combat',
        normalizedText: 'Summon a flock of metaphysical ducks.',
      }),
    ];

    const stats = collectActiveAbilityStats(units);
    expect(stats).toMatchObject({
      totalChecked: 7,
      totalParsed: 4,
      totalFailed: 3,
      complete: 2,
      escapeHatch: 0,
      unsupportedEngineGap: 1,
      unsupportedUnparsedClause: 1,
      otherStatus: 0,
      latexListTokenFailures: 2,
      basePassedFunctionsLikeDeltaFailures: 1,
    });
    expect(
      stats.complete +
        stats.escapeHatch +
        stats.unsupportedEngineGap +
        stats.unsupportedUnparsedClause +
        stats.otherStatus,
    ).toBe(stats.totalParsed);
    expect(stats.byCorpus.maneuver).toMatchObject({
      totalChecked: 2,
      totalParsed: 1,
      totalFailed: 1,
      complete: 1,
      escapeHatch: 0,
      basePassedFunctionsLikeDeltaFailures: 1,
    });
    expect(stats.byCorpus.cantrip).toMatchObject({
      totalChecked: 1,
      totalParsed: 1,
      unsupportedEngineGap: 1,
    });
    expect(stats.byCorpus.spell).toMatchObject({
      totalChecked: 4,
      totalParsed: 2,
      totalFailed: 2,
      complete: 1,
      escapeHatch: 0,
      unsupportedUnparsedClause: 1,
      latexListTokenFailures: 2,
    });

    const formatted = formatActiveAbilityStats(stats);
    expect(formatted).toContain('=== Active Ability Parse & Lowering Stats ===');
    expect(formatted).toContain('total');
    expect(formatted).toContain('maneuver');
    expect(formatted).toContain('cantrip');
    expect(formatted).toContain('spell');

    // Verify mutual exclusivity invariant across the full real corpus as well.
    const realStats = collectActiveAbilityStats(auditReport.units);
    expect(realStats.totalParsed + realStats.totalFailed).toBe(realStats.totalChecked);
    expect(
      realStats.complete +
        realStats.escapeHatch +
        realStats.unsupportedEngineGap +
        realStats.unsupportedUnparsedClause +
        realStats.otherStatus,
    ).toBe(realStats.totalParsed);
  });

  it('formats compact audit summary without unmapped macros, missing mechanics, or clusters', () => {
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
    };
    const report = {
      ...runRulesAudit({ escapeHatches: syntheticHatches }),
      duplicateUnitKeys: ['spell:dup'],
      missingFunctionsLikeBases: ['spell:missing-base'],
      excludedFunctionsLikeGaps: ['spell:excluded-gap'],
      unclassifiedUnitKeys: ['spell:unclassified'],
    };

    const compact = formatCompactAuditSummary(report);
    expect(compact).toContain('=== Rise Rules Corpus Audit ===');
    expect(compact).toContain('Counts:');
    expect(compact).toContain('Per-Corpus Breakdown:');
    expect(compact).toContain('DUPLICATE UNIT KEYS (1):');
    expect(compact).toContain('MISSING FUNCTIONS_LIKE BASES (1):');
    expect(compact).toContain('EXCLUDED NON-COMBAT FUNCTIONS_LIKE GAPS (1):');
    expect(compact).toContain('UNCLASSIFIED UNITS (1):');
    expect(compact).toContain('[RULE OF TWO CANDIDATE]');
    expect(compact).not.toContain('Unmapped LaTeX Macros');
    expect(compact).not.toContain('Stage 5b Missing-Mechanic Shortlist');
    expect(compact).not.toContain('Top Clustered Clauses');
  });
});
