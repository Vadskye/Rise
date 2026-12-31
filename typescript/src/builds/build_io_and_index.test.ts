import { describe, expect, it, vi } from 'vitest';
import {
  lookupManeuver,
  lookupManeuverCanonicalName,
  lookupSpell,
  lookupSpellCanonicalName,
} from './ability_index';
import { listBuildGroupFiles, resolveBuildFilePath } from './build_file_paths';
import { loadRawBuild } from './build_loader';
import * as buildNormalizer from './build_normalizer';
import { parseBuildSpec } from './build_validator';
import { generateStockBuildSpecs } from './creature_to_build_spec';
import { readBuildFile, readBuildGroup } from './read_build_file';

describe('ability_index', () => {
  it('looks up maneuvers case-insensitively with trimming', () => {
    const entry = lookupManeuver('  cOuNtErStRiKe  ');
    expect(entry).not.toBeNull();
    expect(entry!.name).toBe('Counterstrike');
    expect(entry!.rank).toBeGreaterThanOrEqual(1);
    expect(lookupManeuverCanonicalName('  counterstrike ')).toBe('Counterstrike');
  });

  it('looks up spells and cantrips (rank 0) case-insensitively with trimming', () => {
    const spell = lookupSpell('  instant RETRIEVAL  ');
    expect(spell).not.toBeNull();
    expect(spell!.name).toBe('Instant Retrieval');
    expect(spell!.rank).toBeGreaterThanOrEqual(1);
    expect(lookupSpellCanonicalName('  INSTANT retrieval ')).toBe('Instant Retrieval');

    const cantrip = lookupSpell('  fAbRiCaTe TrInKeT  ');
    expect(cantrip).not.toBeNull();
    expect(cantrip!.name).toBe('Fabricate Trinket');
    expect(cantrip!.rank).toBe(0);
    expect(lookupSpellCanonicalName('fabricate trinket')).toBe('Fabricate Trinket');
  });

  it('returns null for unknown maneuvers and spells', () => {
    expect(lookupManeuver('Definitely Not A Real Maneuver')).toBeNull();
    expect(lookupManeuverCanonicalName('Definitely Not A Real Maneuver')).toBeNull();
    expect(lookupSpell('Definitely Not A Real Spell')).toBeNull();
    expect(lookupSpellCanonicalName('Definitely Not A Real Spell')).toBeNull();
  });
});

describe('build_file_paths', () => {
  it('resolves build file paths with and without .json extension', () => {
    const withExt = resolveBuildFilePath('custom/sevrin.json');
    const withoutExt = resolveBuildFilePath('custom/sevrin');
    expect(withExt).toBe(withoutExt);
    expect(withExt.endsWith('sevrin.json')).toBe(true);
  });

  it('throws when build file does not exist', () => {
    expect(() => resolveBuildFilePath('custom/does_not_exist_12345')).toThrow(
      /Build file not found/,
    );
  });

  it('lists custom build group files in sorted order', () => {
    const files = listBuildGroupFiles('custom');
    expect(files).toEqual([
      'custom/loonette.json',
      'custom/parrin.json',
      'custom/sevrin.json',
      'custom/stanky.json',
    ]);
  });
});

describe('read_build_file', () => {
  it('validates all generated stock builds cleanly', () => {
    const specs = generateStockBuildSpecs();
    expect(specs).toHaveLength(11);
    for (const spec of specs) {
      const parsed = parseBuildSpec(spec);
      expect(parsed.spec).not.toBeNull();
      expect(parsed.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
      const loaded = loadRawBuild(spec, { throwOnError: false });
      expect(loaded.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    }
  });

  it('validates custom/sevrin.json cleanly with Ascetic bonus archetype ranks', () => {
    const entry = readBuildFile('custom/sevrin.json');
    expect(entry.spec).not.toBeNull();
    expect(entry.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  });

  it('returns spec without errors for custom/sevrin.json when throwOnError is false', () => {
    const entry = readBuildFile('custom/sevrin.json', { throwOnError: false });
    expect(entry.spec).not.toBeNull();
    const errors = entry.diagnostics.filter((d) => d.severity === 'error');
    expect(errors).toEqual([]);
  });

  it('reads all 4 valid custom builds via readBuildGroup', () => {
    const entries = readBuildGroup('custom');
    expect(entries).toHaveLength(4);
    for (const entry of entries) {
      expect(entry.spec).not.toBeNull();
      expect(entry.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    }
  });
});

describe('parseBuildSpec normalization and draft-field stripping', () => {
  it('runs normalizeBuildSpec once per parseBuildSpec call and strips draft-only fields', () => {
    const spy = vi.spyOn(buildNormalizer, 'normalizeBuildSpec');
    try {
      const fighterSpec = generateStockBuildSpecs({ classes: ['fighter'], level: 11 })[0];

      spy.mockClear();
      const rawWithDraftFields = {
        ...fighterSpec,
        rawArchetypes: [{ field: 'archetype_name_0', rawValue: 'Martial Mastery', rank: 3 }],
        unmappedEntries: [{ field: 'archetype_name_1', rawValue: 'Unknown' }],
        abilities: {
          ...fighterSpec.abilities,
          unmappedRaw: ['Custom House Rule'],
        },
      };

      const result = parseBuildSpec(rawWithDraftFields);
      expect(spy).toHaveBeenCalledTimes(1);
      expect(result.spec).not.toBeNull();
      expect('rawArchetypes' in result.spec!).toBe(false);
      expect('unmappedEntries' in result.spec!).toBe(false);
      expect('unmappedRaw' in result.spec!.abilities).toBe(false);
    } finally {
      spy.mockRestore();
    }
  });

  it('runs normalizeBuildSpec once per loadRawBuild call', () => {
    const spy = vi.spyOn(buildNormalizer, 'normalizeBuildSpec');
    try {
      const entry = readBuildFile('outliers/buff_stacking_caster.json');
      expect(entry.spec).not.toBeNull();

      spy.mockClear();
      const loaded = loadRawBuild(entry.spec, { throwOnError: false });
      expect(spy).toHaveBeenCalledTimes(1);
      expect('rawArchetypes' in loaded.spec).toBe(false);
      expect('unmappedEntries' in loaded.spec).toBe(false);
      expect('unmappedRaw' in loaded.spec.abilities).toBe(false);
    } finally {
      spy.mockRestore();
    }
  });
});
