import { describe, expect, it } from 'vitest';
import { ARCHETYPE_REGISTRY } from '@src/builds/archetype_registry';
import { getArchetypeRankAbilities } from '@src/classes/archetypes';
import type { ClassArchetype } from '@src/classes/types';
import type { BuildDiagnostic } from '@src/builds/build_spec_types';
import {
  composeBuildSpec,
  listComponentOptions,
  resolveArchetypeTuple,
  resolveArmorByTier,
  selectCompiledAbilities,
} from './compose';
import { STANDARD_ARCHETYPE_AUGMENTS, STOCK_CLASS_NAMES } from './registry';

describe('build components composer', () => {
  it('covers every archetype that grants Augmented Maneuvers in STANDARD_ARCHETYPE_AUGMENTS', () => {
    const archetypesWithAugments: ClassArchetype[] = [];
    for (const arch of Object.keys(ARCHETYPE_REGISTRY) as ClassArchetype[]) {
      if (arch === 'Blank') {
        continue;
      }
      const features = getArchetypeRankAbilities(arch);
      if (features.some((f) => f.name === 'Augmented Maneuvers')) {
        archetypesWithAugments.push(arch);
      }
    }
    expect(archetypesWithAugments.length).toBeGreaterThanOrEqual(6);
    for (const arch of archetypesWithAugments) {
      expect(STANDARD_ARCHETYPE_AUGMENTS[arch as Exclude<ClassArchetype, 'Blank'>]).toBeTruthy();
    }
  });

  it('rejects duplicate attributes and out-of-range levels', () => {
    expect(() =>
      composeBuildSpec({
        baseClass: 'fighter',
        level: 5,
        focusAttributes: ['strength', 'strength'],
      }),
    ).toThrow(/distinct/i);

    expect(() =>
      composeBuildSpec({
        baseClass: 'fighter',
        level: 0,
      }),
    ).toThrow(/between 1 and 21/i);

    expect(() =>
      composeBuildSpec({
        baseClass: 'fighter',
        level: 22,
      }),
    ).toThrow(/between 1 and 21/i);
  });

  it('applies 3/3/1/1/1/1 base attributes and omits zero scaling at level 1-2', () => {
    const lv1 = composeBuildSpec({ baseClass: 'barbarian', level: 1 });
    expect(lv1.baseAttributes).toEqual({
      strength: 3,
      dexterity: 1,
      constitution: 3,
      intelligence: 1,
      perception: 1,
      willpower: 1,
    });
    expect(lv1.attributeScaling).toEqual({});

    const lv11 = composeBuildSpec({ baseClass: 'barbarian', level: 11 });
    expect(lv11.attributeScaling).toEqual({ strength: 2, constitution: 2 });
  });

  it('pads 0/1/2/3 archetype overrides and rejects duplicates or >3 entries', () => {
    expect(resolveArchetypeTuple('fighter')).toEqual([
      'MartialMastery',
      'EquipmentTraining',
      'CombatDiscipline',
    ]);
    expect(resolveArchetypeTuple('fighter', ['Tactician'])).toEqual([
      'Tactician',
      'MartialMastery',
      'EquipmentTraining',
    ]);
    expect(resolveArchetypeTuple('fighter', ['Sentinel', 'Tactician'])).toEqual([
      'Sentinel',
      'Tactician',
      'MartialMastery',
    ]);
    expect(resolveArchetypeTuple('fighter', ['Sentinel', 'Tactician', 'Battlerager'])).toEqual([
      'Sentinel',
      'Tactician',
      'Battlerager',
    ]);
    expect(() => resolveArchetypeTuple('fighter', ['Sentinel', 'Sentinel'])).toThrow(/duplicate/i);
    expect(() =>
      resolveArchetypeTuple('fighter', ['Sentinel', 'Tactician', 'Battlerager', 'MartialMastery']),
    ).toThrow(/at most 3/i);
  });

  it('pads unused archetype slots with Blank when isolate is true', () => {
    expect(resolveArchetypeTuple('fighter', ['Sentinel'], true)).toEqual([
      'Sentinel',
      'Blank',
      'Blank',
    ]);
    expect(resolveArchetypeTuple('fighter', [], true)).toEqual(['Blank', 'Blank', 'Blank']);
    expect(resolveArchetypeTuple('fighter', ['Blank', 'Blank'], true)).toEqual([
      'Blank',
      'Blank',
      'Blank',
    ]);
    expect(() => resolveArchetypeTuple('fighter', ['Sentinel', 'Sentinel'], true)).toThrow(
      /duplicate/i,
    );
  });

  it('resolves armor and shield tiers with deterministic tie-breaking across ranks', () => {
    expect(resolveArmorByTier('body_armor', 'none', 1)).toBeUndefined();
    expect(resolveArmorByTier('body_armor', 'light', 1)).toBe('rawhide');
    expect(resolveArmorByTier('body_armor', 'medium', 1)).toBe('scale');
    expect(resolveArmorByTier('body_armor', 'heavy', 1)).toBe('breastplate');
    expect(resolveArmorByTier('shield', 'heavy', 1)).toBe('tower shield');

    expect(resolveArmorByTier('body_armor', 'light', 5)).toBe('mail shirt');
    expect(resolveArmorByTier('body_armor', 'medium', 5)).toBe('brigandine');
    expect(resolveArmorByTier('body_armor', 'heavy', 5)).toBe('half plate');
    expect(resolveArmorByTier('body_armor', 'heavy', 7)).toBe('full plate');
  });

  it('handles sparse mystic spheres and odd-only combat styles without throwing', () => {
    const enchantmentR1 = selectCompiledAbilities('Enchantment', 1);
    expect(enchantmentR1.spells.length).toBeLessThanOrEqual(3);
    expect(enchantmentR1.spells.length).toBeGreaterThanOrEqual(1);

    const universalR7 = selectCompiledAbilities('Universal', 7);
    expect(universalR7.kind).toBe('sphere');

    const bruteForceR2 = selectCompiledAbilities('Brute Force', 2);
    expect(bruteForceR2.kind).toBe('style');
    expect(bruteForceR2.maneuvers.length).toBeGreaterThanOrEqual(1);
    expect(bruteForceR2.maneuvers.length).toBeLessThanOrEqual(3);

    expect(selectCompiledAbilities('none', 7)).toEqual({
      maneuvers: [],
      spells: [],
      kind: 'none',
    });
    expect(selectCompiledAbilities('generic_spells', 5)).toEqual({
      maneuvers: [],
      spells: ['Armor Bolt Rank 5', 'Fortitude Bolt Rank 5', 'Reflex Cone Rank 5'],
      kind: 'generic_spells',
    });
  });

  it('attaches EsotericWarrior Flurry Maneuver only to eligible strike maneuvers and warns on skipped ones', () => {
    const diagnostics: BuildDiagnostic[] = [];
    const spec = composeBuildSpec(
      {
        baseClass: 'monk',
        level: 11,
        abilities: 'Dirty Fighting',
      },
      diagnostics,
    );
    expect(spec.archetypes[0].archetype).toBe('EsotericWarrior');
    expect(spec.abilities.augments).toBeDefined();
    for (const aug of spec.abilities.augments ?? []) {
      expect(aug.augment).toBe('Flurry Maneuver');
    }
    expect(diagnostics.every((d) => d.code === 'COMPONENT_COMPATIBILITY_WARNING')).toBe(true);
  });

  it('rejects unknown weapon and unknown ability source', () => {
    expect(() =>
      composeBuildSpec({
        baseClass: 'fighter',
        level: 1,
        weapons: ['lightsaber' as never],
      }),
    ).toThrow(/unknown weapon/i);

    expect(() =>
      composeBuildSpec({
        baseClass: 'fighter',
        level: 1,
        abilities: 'Not A Real Sphere',
      }),
    ).toThrow(/unknown ability source/i);
  });

  it('composes all 11 stock classes cleanly and lists component options', () => {
    for (const cls of STOCK_CLASS_NAMES) {
      const spec = composeBuildSpec({ baseClass: cls, level: 11 });
      expect(spec.identity.baseClass).toBe(cls);
      expect(spec.archetypes).toHaveLength(3);
    }
    const opts = listComponentOptions();
    expect(opts.classes).toHaveLength(11);
    expect(opts.combatStyles.length).toBeGreaterThanOrEqual(9);
    expect(opts.mysticSpheres.length).toBeGreaterThanOrEqual(22);
  });
});
