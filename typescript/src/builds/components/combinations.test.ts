import { describe, expect, it } from 'vitest';
import {
  expandComponentCombinations,
  getAllAbilitySources,
  getAllArchetypeCombinations,
  getAllAttributePairs,
  getAllFeatChoices,
  getAllWeaponGroupLoadouts,
  resolveWeaponGroupLoadout,
} from './combinations';

describe('component combinations helper', () => {
  it('expands Cartesian product over requested axes and counts compatibility warnings', () => {
    const entries = expandComponentCombinations({
      classes: ['fighter', 'wizard'],
      levels: [11],
      focusAttributes: [['strength', 'constitution']],
      bodyArmor: ['heavy'],
      shield: ['none'],
      weapons: [{ weapons: ['greataxe'] }],
      abilities: ['Brute Force'],
    });
    expect(entries).toHaveLength(2);
    expect(entries[0].selection.baseClass).toBe('fighter');
    expect(entries[0].selection.name).toBeUndefined();
    expect(entries[0].warningCount).toBe(0);
    expect(entries[1].selection.baseClass).toBe('wizard');
    expect(entries[1].selection.name).toBeUndefined();
    expect(entries[1].draft.equipment.bodyArmor).toBe('full plate');
    expect(entries[1].draft.equipment.weapons).toEqual(['greataxe']);
  });

  it('rejects expansions exceeding maxCombinations', () => {
    expect(() =>
      expandComponentCombinations({
        classes: ['fighter', 'wizard'],
        levels: [5, 11],
        bodyArmor: ['none', 'light', 'medium', 'heavy'],
        maxCombinations: 10,
      }),
    ).toThrow(/exceeding --max-combinations/i);
  });

  it('enumerates all attribute pairs (15)', () => {
    const pairs = getAllAttributePairs();
    expect(pairs).toHaveLength(15);
    const entries = expandComponentCombinations({
      classes: ['fighter'],
      levels: [11],
      focusAttributes: pairs,
    });
    expect(entries).toHaveLength(15);
    const pairKeys = new Set(entries.map((e) => e.selection.focusAttributes!.join(',')));
    expect(pairKeys.size).toBe(15);
  });

  it('enumerates all archetype combinations (10 per class)', () => {
    expect(getAllArchetypeCombinations('fighter')).toHaveLength(10);
    expect(getAllArchetypeCombinations('wizard')).toHaveLength(10);

    const entries = expandComponentCombinations({
      classes: ['fighter', 'wizard'],
      levels: [11],
      archetypes: 'all',
    });
    expect(entries).toHaveLength(20);
    expect(entries.filter((e) => e.selection.baseClass === 'fighter')).toHaveLength(10);
    expect(entries.filter((e) => e.selection.baseClass === 'wizard')).toHaveLength(10);
  });

  it('enumerates all weapon group loadouts (11) and preserves weaponGroup explicitly', () => {
    const loadouts = getAllWeaponGroupLoadouts();
    expect(loadouts).toHaveLength(11);
    const axesLoadout = loadouts.find((entry) => entry.group === 'Axes');
    expect(axesLoadout).toBeDefined();
    expect(axesLoadout!.weapons.filter((w) => w === 'handaxe')).toHaveLength(2);
    expect(axesLoadout!.weapons.filter((w) => w === 'greataxe')).toHaveLength(1);

    const entries = expandComponentCombinations({
      classes: ['fighter'],
      levels: [11],
      weapons: loadouts,
    });
    expect(entries).toHaveLength(11);
    const axesEntry = entries.find((e) => e.selection.weaponGroup === 'Axes');
    expect(axesEntry).toBeDefined();
    expect(axesEntry!.selection.name).toBeUndefined();
    expect(axesEntry!.draft.equipment.weapons.filter((w) => w === 'handaxe')).toHaveLength(2);
    expect(axesEntry!.draft.equipment.weapons.filter((w) => w === 'greataxe')).toHaveLength(1);

    // Cloned weapons array still preserves explicit weaponGroup without WeakMap identity
    const clonedEntries = expandComponentCombinations({
      classes: ['fighter'],
      levels: [11],
      weapons: [{ group: axesLoadout!.group, weapons: [...axesLoadout!.weapons] }],
    });
    expect(clonedEntries[0].selection.weaponGroup).toBe('Axes');
    expect(clonedEntries[0].selection.name).toBeUndefined();
  });

  it('resolves individual weapon group loadouts by normalized name or shorthand', () => {
    const clublike = resolveWeaponGroupLoadout('clublike');
    expect(clublike).toBeDefined();
    expect(clublike!.group).toBe('Club-like weapons');
    expect(clublike!.weapons.length).toBeGreaterThan(0);

    expect(resolveWeaponGroupLoadout('Club-like weapons')).toEqual(clublike);
    expect(resolveWeaponGroupLoadout('axes')?.group).toBe('Axes');
    expect(resolveWeaponGroupLoadout('armor')?.group).toBe('Armor weapons');
    expect(resolveWeaponGroupLoadout('armor weapons')?.group).toBe('Armor weapons');
    expect(resolveWeaponGroupLoadout('greataxe')).toBeUndefined();
    expect(resolveWeaponGroupLoadout('   ')).toBeUndefined();
  });

  it('enumerates all ability sources (32, includes generic_spells, excludes none)', () => {
    const abilities = getAllAbilitySources();
    expect(abilities).toHaveLength(32);
    expect(abilities).toContain('generic_spells');
    expect(abilities).not.toContain('none');
  });

  it('enumerates all feat choices (89 unique sorted) and forwards isolateArchetypes', () => {
    const featChoices = getAllFeatChoices();
    expect(featChoices).toHaveLength(89);
    const names = featChoices.map((group) => group[0].name);
    expect(new Set(names).size).toBe(89);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));

    const entries = expandComponentCombinations({
      classes: ['fighter'],
      levels: [12],
      archetypes: [['Sentinel']],
      isolateArchetypes: true,
    });
    expect(entries).toHaveLength(1);
    expect(entries[0].selection.isolateArchetypes).toBe(true);
    expect(entries[0].draft.archetypes.map((a) => a.archetype)).toEqual([
      'Sentinel',
      'Blank',
      'Blank',
    ]);
  });
});
