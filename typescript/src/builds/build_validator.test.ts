import { describe, expect, it } from 'vitest';
import { COMPILED_FEATS } from '@src/compiler/lower/feat_passive_lower';
import { ARCHETYPE_REGISTRY, resolveArchetypeKey } from './archetype_registry';
import { normalizeBuildSpec } from './build_normalizer';
import type { CharacterBuildSpec, NormalizedBuildDraft, RawBuildDraft } from './build_spec_types';
import { assertValidBuildSpec, parseBuildSpec } from './build_validator';

function makeMinimalSpec(overrides: Partial<CharacterBuildSpec> = {}): CharacterBuildSpec {
  return {
    schemaVersion: 1,
    name: 'Test Fighter',
    identity: {
      baseClass: 'fighter',
      level: 3,
      size: 'medium',
    },
    baseAttributes: {
      strength: 2,
      dexterity: 1,
      constitution: 2,
      intelligence: 0,
      perception: 1,
      willpower: 0,
    },
    attributeScaling: {
      strength: 1,
    },
    archetypes: [
      { archetype: 'CombatDiscipline', rank: 1 },
      { archetype: 'EquipmentTraining', rank: 1 },
      { archetype: 'MartialMastery', rank: 1 },
    ],
    feats: [],
    equipment: {
      bodyArmor: 'mail shirt',
      shield: 'buckler',
      weapons: ['greatsword'],
    },
    abilities: {
      maneuvers: ['Wild Swing'],
      spells: ['Feather Fall'],
    },
    ...overrides,
  };
}

describe('archetype_registry', () => {
  it('registers all 65 non-Blank archetypes', () => {
    expect(Object.keys(ARCHETYPE_REGISTRY)).toHaveLength(65);
  });

  it('disambiguates Divine Magic and Arcane Magic using baseClass', () => {
    expect(resolveArchetypeKey('Divine Magic', 'cleric')).toBe('ClericDivineMagic');
    expect(resolveArchetypeKey('Divine Magic', 'paladin')).toBe('PaladinDivineMagic');
    expect(resolveArchetypeKey('Divine Magic', 'fighter')).toBeNull();
    expect(resolveArchetypeKey('Divine Magic')).toBeNull();

    expect(resolveArchetypeKey('Arcane Magic', 'sorcerer')).toBe('SorcererArcaneMagic');
    expect(resolveArchetypeKey('Arcane Magic', 'wizard')).toBe('WizardArcaneMagic');
    expect(resolveArchetypeKey('Arcane Magic', 'rogue')).toBeNull();
    expect(resolveArchetypeKey('Arcane Magic')).toBeNull();
  });

  it('resolves display names, canonical keys, Blank, and rejects empty strings', () => {
    expect(resolveArchetypeKey('Battleforged Resilience')).toBe('BattleforgedResilience');
    expect(resolveArchetypeKey('ClericDivineMagic')).toBe('ClericDivineMagic');
    expect(resolveArchetypeKey('jack of all trades')).toBe('JackOfAllTrades');
    expect(resolveArchetypeKey('Dragon Archetype')).toBe('Dragon');
    expect(resolveArchetypeKey('blank')).toBe('Blank');
    expect(resolveArchetypeKey('   ')).toBeNull();
    expect(resolveArchetypeKey('Not An Archetype')).toBeNull();
  });
});

describe('normalizeBuildSpec', () => {
  it('returns non-object input unchanged', () => {
    expect(normalizeBuildSpec(null)).toBeNull();
    expect(normalizeBuildSpec('oops')).toBe('oops');
    expect(normalizeBuildSpec([1, 2])).toEqual([1, 2]);
  });

  it('resolves rawArchetypes and known unmappedRaw abilities without mutating input', () => {
    const raw: RawBuildDraft = {
      ...makeMinimalSpec({
        identity: { baseClass: 'cleric', level: 3, size: 'medium' },
        archetypes: [],
      }),
      abilities: {
        maneuvers: ['Wild Swing'],
        spells: [],
        unmappedRaw: ['wild swing', 'feather fall', 'Unknown Homebrew Thing'],
      },
      rawArchetypes: [
        { field: 'archetype_name_0', rawValue: 'Divine Magic', rank: 1 },
        { field: 'archetype_name_1', rawValue: 'Mystery Archetype', rank: 1 },
      ],
    };

    const normalized = normalizeBuildSpec(raw) as NormalizedBuildDraft;

    // Input is untouched
    expect(raw.archetypes).toEqual([]);
    expect(raw.rawArchetypes).toHaveLength(2);
    expect(raw.abilities.unmappedRaw).toHaveLength(3);

    // Output is normalized
    expect((normalized as RawBuildDraft).rawArchetypes).toBeUndefined();
    expect(normalized.archetypes).toEqual([{ archetype: 'ClericDivineMagic', rank: 1 }]);
    expect(normalized.unmappedEntries).toEqual([
      { field: 'archetype_name_1', rawValue: 'Mystery Archetype' },
    ]);
    expect(normalized.abilities.maneuvers).toEqual(['Wild Swing']);
    expect(normalized.abilities.spells).toEqual(['Feather Fall']);
    expect(normalized.abilities.unmappedRaw).toEqual(['Unknown Homebrew Thing']);
  });
});

describe('parseBuildSpec', () => {
  it('accepts a valid minimal spec with zero diagnostics', () => {
    const result = parseBuildSpec(makeMinimalSpec());
    expect(result.spec).not.toBeNull();
    expect(result.diagnostics).toEqual([]);
  });

  it('reports SCHEMA_ERROR for non-object root, bad version, missing fields, bad level, and non-finite numbers', () => {
    expect(parseBuildSpec(null).diagnostics.map((d) => d.code)).toEqual(['SCHEMA_ERROR']);

    const bad = parseBuildSpec({
      schemaVersion: 2,
      name: '',
      identity: { baseClass: 'fighter', level: 22, size: '' },
      baseAttributes: {
        strength: Number.NaN,
        dexterity: 0,
        constitution: 0,
        intelligence: 0,
        perception: 0,
        willpower: Number.POSITIVE_INFINITY,
      },
      attributeScaling: { strength: Number.NaN },
      archetypes: 'not-an-array',
      feats: [],
      equipment: { weapons: [] },
      abilities: { maneuvers: [], spells: [] },
    });

    expect(bad.spec).toBeNull();
    expect(bad.diagnostics.every((d) => d.code === 'SCHEMA_ERROR')).toBe(true);
    expect(bad.diagnostics.length).toBeGreaterThanOrEqual(7);
  });

  it('reports UNKNOWN_CLASS, UNKNOWN_ARCHETYPE, UNKNOWN_ARMOR, UNKNOWN_SHIELD, UNKNOWN_WEAPON, and UNKNOWN_ABILITY', () => {
    const result = parseBuildSpec({
      ...makeMinimalSpec(),
      identity: {
        baseClass: 'time_lord',
        level: 3,
        size: 'medium',
      },
      archetypes: [{ archetype: 'FakeArchetype', rank: 1 }],
      equipment: {
        bodyArmor: 'cardboard',
        shield: 'trash lid',
        weapons: ['lightsaber'],
        weaponMults: ['phaser'],
      },
      abilities: {
        maneuvers: ['No Such Maneuver'],
        spells: ['No Such Spell'],
      },
    });

    expect(result.spec).toBeNull();
    const codes = result.diagnostics.map((d) => d.code);
    expect(codes).toContain('UNKNOWN_CLASS');
    expect(codes).toContain('UNKNOWN_ARCHETYPE');
    expect(codes).toContain('UNKNOWN_ARMOR');
    expect(codes).toContain('UNKNOWN_SHIELD');
    expect(codes.filter((c) => c === 'UNKNOWN_WEAPON')).toHaveLength(2);
    expect(codes.filter((c) => c === 'UNKNOWN_ABILITY')).toHaveLength(2);
  });

  it('suggests canonical casing on UNKNOWN_FEAT', () => {
    const result = parseBuildSpec(
      makeMinimalSpec({
        feats: [{ name: 'arbalist' }],
      }),
    );

    expect(result.spec).toBeNull();
    expect(result.diagnostics).toHaveLength(1);
    expect(result.diagnostics[0].code).toBe('UNKNOWN_FEAT');
    expect(result.diagnostics[0].message).toContain('Arbalist');
  });

  it('enforces archetype rank rules and skips Blank cleanly', () => {
    const result = parseBuildSpec(
      makeMinimalSpec({
        identity: { baseClass: 'fighter', level: 3, size: 'medium' },
        archetypes: [
          { archetype: 'Blank', rank: 0 },
          { archetype: 'CombatDiscipline', rank: 2 }, // > ceil(3/3) = 1
          { archetype: 'CombatDiscipline', rank: 2 }, // duplicate + total > 3
        ],
      }),
    );

    expect(result.spec).toBeNull();
    const rankErrors = result.diagnostics.filter((d) => d.code === 'ILLEGAL_ARCHETYPE_RANK');
    expect(rankErrors.length).toBeGreaterThanOrEqual(3);
  });

  it('emits UNCOMPILED_FEAT and FEAT_PREREQUISITE_UNPARSED warnings for valid feats', () => {
    const result = parseBuildSpec(
      makeMinimalSpec({
        feats: [{ name: 'Awareness Specialization' }],
      }),
    );

    expect(result.spec).not.toBeNull();
    expect(result.diagnostics.map((d) => d.code)).toEqual([
      'UNCOMPILED_FEAT',
      'FEAT_PREREQUISITE_UNPARSED',
    ]);
    expect(result.diagnostics.every((d) => d.severity === 'warning')).toBe(true);
  });

  it('suppresses UNCOMPILED_FEAT for compiled Stage 5c + 5g-1 + 5g-2b feats while preserving FEAT_PREREQUISITE_UNPARSED', () => {
    const result = parseBuildSpec(
      makeMinimalSpec({
        feats: [{ name: 'Toughness' }],
      }),
    );

    expect(result.spec).not.toBeNull();
    expect(result.diagnostics.map((d) => d.code)).toEqual(['FEAT_PREREQUISITE_UNPARSED']);
    expect(result.diagnostics[0].severity).toBe('warning');
    expect(COMPILED_FEATS.size).toBe(77);
    expect(COMPILED_FEATS.has('Toughness')).toBe(true);
    expect(COMPILED_FEATS.has('Arbalist')).toBe(true);
    expect(COMPILED_FEATS.has('Blood Magic')).toBe(true);
    expect(COMPILED_FEATS.has('Awareness Specialization')).toBe(false);
  });

  it('emits ABILITY_CASING_MISMATCH warnings for case-insensitive maneuver/spell matches', () => {
    const result = parseBuildSpec(
      makeMinimalSpec({
        abilities: {
          maneuvers: ['wild swing'],
          spells: ['feather fall'],
        },
      }),
    );

    expect(result.spec).not.toBeNull();
    expect(result.diagnostics.map((d) => d.code)).toEqual([
      'ABILITY_CASING_MISMATCH',
      'ABILITY_CASING_MISMATCH',
    ]);
  });

  it('emits UNMAPPED_ROLL20_ENTRY warnings for remaining unmapped items and strips draft-only keys', () => {
    const result = parseBuildSpec({
      ...makeMinimalSpec(),
      abilities: {
        maneuvers: ['Wild Swing'],
        spells: [],
        unmappedRaw: ['Mystery Ability'],
      },
      rawArchetypes: [{ field: 'archetype_name_0', rawValue: 'Divine Magic', rank: 1 }],
    } satisfies RawBuildDraft);

    expect(result.spec).not.toBeNull();
    expect(result.diagnostics.map((d) => d.code)).toEqual([
      'UNMAPPED_ROLL20_ENTRY',
      'UNMAPPED_ROLL20_ENTRY',
    ]);
    expect('rawArchetypes' in result.spec!).toBe(false);
    expect('unmappedEntries' in result.spec!).toBe(false);
    expect('unmappedRaw' in result.spec!.abilities).toBe(false);
  });
});

describe('assertValidBuildSpec', () => {
  it('allows warnings when strict is false and throws on warnings when strict is true', () => {
    const { diagnostics } = parseBuildSpec(
      makeMinimalSpec({
        feats: [{ name: 'Awareness Specialization' }],
      }),
    );

    expect(() => assertValidBuildSpec(diagnostics, false)).not.toThrow();
    expect(() => assertValidBuildSpec(diagnostics, true)).toThrow(/UNCOMPILED_FEAT/);
  });

  it('always throws on errors even when strict is false', () => {
    const { diagnostics } = parseBuildSpec(
      makeMinimalSpec({
        feats: [{ name: 'Totally Fake Feat' }],
      }),
    );

    expect(() => assertValidBuildSpec(diagnostics, false)).toThrow(/UNKNOWN_FEAT/);
  });
});

describe('specialMaterials validation', () => {
  it('accepts dual-wielded identical weapons with distinct materials and preserves dragonType', () => {
    const result = parseBuildSpec(
      makeMinimalSpec({
        equipment: {
          bodyArmor: 'mail shirt',
          weapons: ['smallsword', 'smallsword'],
          specialMaterials: [
            { weaponIndex: 0, material: 'diamondsteel' },
            { weaponIndex: 1, material: 'Dragonfang', dragonType: 'Red' },
          ],
        },
      }),
    );

    expect(result.spec).not.toBeNull();
    expect(result.diagnostics).toEqual([]);
    expect(result.spec?.equipment.specialMaterials).toEqual([
      { weaponIndex: 0, material: 'diamondsteel' },
      { weaponIndex: 1, material: 'Dragonfang', dragonType: 'Red' },
    ]);
  });

  it('rejects non-array specialMaterials', () => {
    const result = parseBuildSpec(
      makeMinimalSpec({
        equipment: {
          weapons: ['greatsword'],
          specialMaterials: { greatsword: 'diamondsteel' } as unknown as NonNullable<
            CharacterBuildSpec['equipment']['specialMaterials']
          >,
        },
      }),
    );

    expect(result.spec).toBeNull();
    expect(result.diagnostics).toEqual([
      expect.objectContaining({
        code: 'SCHEMA_ERROR',
        path: 'equipment.specialMaterials',
      }),
    ]);
  });

  it('rejects duplicate, out-of-bounds, and non-integer weaponIndex entries', () => {
    const result = parseBuildSpec(
      makeMinimalSpec({
        equipment: {
          weapons: ['smallsword', 'smallsword'],
          specialMaterials: [
            { weaponIndex: 0, material: 'diamondsteel' },
            { weaponIndex: 0, material: 'adamantine' },
            { weaponIndex: 2, material: 'mithral' },
            { weaponIndex: -1, material: 'cold iron' },
            { weaponIndex: 0.5, material: 'silver' },
          ],
        },
      }),
    );

    expect(result.spec).toBeNull();
    const indexErrors = result.diagnostics.filter((d) => d.path.endsWith('.weaponIndex'));
    expect(indexErrors).toHaveLength(4);
    expect(indexErrors.every((d) => d.code === 'SCHEMA_ERROR')).toBe(true);
  });

  it('rejects empty material and empty dragonType strings', () => {
    const result = parseBuildSpec(
      makeMinimalSpec({
        equipment: {
          weapons: ['smallsword', 'smallsword'],
          specialMaterials: [
            { weaponIndex: 0, material: '   ' },
            { weaponIndex: 1, material: 'Dragonfang', dragonType: '  ' },
          ],
        },
      }),
    );

    expect(result.spec).toBeNull();
    expect(result.diagnostics.map((d) => d.path)).toEqual([
      'equipment.specialMaterials[0].material',
      'equipment.specialMaterials[1].dragonType',
    ]);
    expect(result.diagnostics.every((d) => d.code === 'SCHEMA_ERROR')).toBe(true);
  });

  it('rejects UNKNOWN_MATERIAL for unrecognized material IDs', () => {
    const result = parseBuildSpec(
      makeMinimalSpec({
        equipment: {
          weapons: ['greatsword'],
          specialMaterials: [{ weaponIndex: 0, material: 'unobtainium' }],
        },
      }),
    );

    expect(result.spec).toBeNull();
    expect(result.diagnostics).toEqual([
      expect.objectContaining({
        severity: 'error',
        code: 'UNKNOWN_MATERIAL',
        path: 'equipment.specialMaterials[0].material',
      }),
    ]);
  });

  it('enforces INVALID_DRAGON_TYPE errors for missing/unknown Dragonfang types and warns on non-Dragonfang', () => {
    const missingAndInvalid = parseBuildSpec(
      makeMinimalSpec({
        equipment: {
          weapons: ['smallsword', 'smallsword'],
          specialMaterials: [
            { weaponIndex: 0, material: 'Dragonfang' },
            { weaponIndex: 1, material: 'Ancient Dragonfang', dragonType: 'Plasma' },
          ],
        },
      }),
    );

    expect(missingAndInvalid.spec).toBeNull();
    expect(missingAndInvalid.diagnostics.filter((d) => d.code === 'INVALID_DRAGON_TYPE')).toEqual([
      expect.objectContaining({
        severity: 'error',
        path: 'equipment.specialMaterials[0].dragonType',
      }),
      expect.objectContaining({
        severity: 'error',
        path: 'equipment.specialMaterials[1].dragonType',
      }),
    ]);

    const extraOnNonDragonfang = parseBuildSpec(
      makeMinimalSpec({
        equipment: {
          weapons: ['greatsword'],
          specialMaterials: [{ weaponIndex: 0, material: 'diamondsteel', dragonType: 'Red' }],
        },
      }),
    );

    expect(extraOnNonDragonfang.spec).not.toBeNull();
    expect(extraOnNonDragonfang.diagnostics).toEqual([
      expect.objectContaining({
        severity: 'warning',
        code: 'INVALID_DRAGON_TYPE',
        path: 'equipment.specialMaterials[0].dragonType',
      }),
    ]);
  });

  it('emits MATERIAL_STRENGTH_WARNING when character Strength is below material requirement', () => {
    const result = parseBuildSpec(
      makeMinimalSpec({
        baseAttributes: {
          strength: 1,
          dexterity: 1,
          constitution: 1,
          intelligence: 0,
          perception: 0,
          willpower: 0,
        },
        attributeScaling: {},
        equipment: {
          weapons: ['greatsword'], // Heavy weapon
          specialMaterials: [{ weaponIndex: 0, material: 'adamantine' }], // minStrHeavy = 2
        },
      }),
    );

    expect(result.spec).not.toBeNull();
    expect(result.diagnostics).toEqual([
      expect.objectContaining({
        severity: 'warning',
        code: 'MATERIAL_STRENGTH_WARNING',
        path: 'equipment.specialMaterials[0].material',
      }),
    ]);
  });
});

describe('abilities.augments validation', () => {
  it('accepts valid maneuver and spell augments with explicit or derived excessRank', () => {
    const result = parseBuildSpec(
      makeMinimalSpec({
        abilities: {
          maneuvers: ['Wild Swing'],
          spells: ['Feather Fall'],
          augments: [
            { augment: 'Mighty Maneuver', targetAbility: 'Wild Swing', excessRank: 1 },
            { augment: 'Distant Spell', targetAbility: 'Feather Fall' },
          ],
        },
      }),
    );

    expect(result.spec).not.toBeNull();
    expect(result.diagnostics).toEqual([]);
  });

  it('rejects UNKNOWN_AUGMENT, missing targetAbility, and cross-kind targeting', () => {
    const result = parseBuildSpec(
      makeMinimalSpec({
        abilities: {
          maneuvers: ['Wild Swing'],
          spells: ['Feather Fall'],
          augments: [
            { augment: 'Nonexistent Augment', targetAbility: 'Wild Swing' },
            { augment: 'Mighty Maneuver', targetAbility: 'Not Listed' },
            { augment: 'Mighty Maneuver', targetAbility: 'Feather Fall' },
            { augment: 'Distant Spell', targetAbility: 'Wild Swing' },
          ],
        },
      }),
    );

    expect(result.spec).toBeNull();
    expect(result.diagnostics).toEqual([
      expect.objectContaining({
        severity: 'error',
        code: 'UNKNOWN_AUGMENT',
        path: 'abilities.augments[0].augment',
      }),
      expect.objectContaining({
        severity: 'error',
        code: 'UNKNOWN_ABILITY',
        path: 'abilities.augments[1].targetAbility',
      }),
      expect.objectContaining({
        severity: 'error',
        code: 'UNKNOWN_AUGMENT',
        path: 'abilities.augments[2].targetAbility',
      }),
      expect.objectContaining({
        severity: 'error',
        code: 'UNKNOWN_AUGMENT',
        path: 'abilities.augments[3].targetAbility',
      }),
    ]);
  });

  it('rejects duplicate augments on the same targetAbility case-insensitively', () => {
    const result = parseBuildSpec(
      makeMinimalSpec({
        abilities: {
          maneuvers: ['Wild Swing'],
          spells: [],
          augments: [
            { augment: 'Mighty Maneuver', targetAbility: 'Wild Swing' },
            { augment: 'mighty maneuver', targetAbility: 'wild swing' },
          ],
        },
      }),
    );

    expect(result.spec).toBeNull();
    expect(result.diagnostics).toEqual([
      expect.objectContaining({
        severity: 'error',
        code: 'UNKNOWN_AUGMENT',
        path: 'abilities.augments[1]',
      }),
    ]);
  });

  it('rejects negative or non-integer excessRank and negative derived excessRank', () => {
    const result = parseBuildSpec(
      makeMinimalSpec({
        identity: { baseClass: 'fighter', level: 3, size: 'medium' },
        archetypes: [{ archetype: 'MartialMastery', rank: 1 }],
        abilities: {
          maneuvers: ['Wild Swing', 'Disarm'],
          spells: [],
          augments: [
            { augment: 'Mighty Maneuver', targetAbility: 'Wild Swing', excessRank: -1 },
            { augment: 'Precise Maneuver', targetAbility: 'Wild Swing', excessRank: 1.5 },
          ],
        },
      }),
    );

    expect(result.spec).toBeNull();
    expect(result.diagnostics.filter((d) => d.code === 'SCHEMA_ERROR')).toHaveLength(2);

    // Derived negative excessRank: MartialMastery rank 1 < Whirlwind+ (rank 5)
    const derivedNeg = parseBuildSpec(
      makeMinimalSpec({
        identity: { baseClass: 'fighter', level: 6, size: 'medium' },
        archetypes: [{ archetype: 'MartialMastery', rank: 1 }],
        abilities: {
          maneuvers: ['Whirlwind+'],
          spells: [],
          augments: [{ augment: 'Mighty Maneuver', targetAbility: 'Whirlwind+' }],
        },
      }),
    );

    expect(derivedNeg.spec).toBeNull();
    expect(
      derivedNeg.diagnostics.some(
        (d) =>
          d.severity === 'error' &&
          d.code === 'UNKNOWN_AUGMENT' &&
          d.path === 'abilities.augments[0].excessRank',
      ),
    ).toBe(true);
  });
});
