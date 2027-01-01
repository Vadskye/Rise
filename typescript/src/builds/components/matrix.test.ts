import { describe, expect, it } from 'vitest';
import {
  expandComponentMatrix,
  formatComponentList,
  parseArchetypeTuple,
  parseComponentMatrixFlags,
} from './matrix';

describe('component matrix helper', () => {
  it('parses default, 1-arg, 2-arg, and 3-arg archetype tuples and rejects >3', () => {
    expect(parseArchetypeTuple('default')).toEqual([]);
    expect(parseArchetypeTuple('')).toEqual([]);
    expect(parseArchetypeTuple('Sentinel')).toEqual(['Sentinel']);
    expect(parseArchetypeTuple('Sentinel+Tactician')).toEqual(['Sentinel', 'Tactician']);
    expect(parseArchetypeTuple('Sentinel+Tactician+Battlerager')).toEqual([
      'Sentinel',
      'Tactician',
      'Battlerager',
    ]);
    expect(() => parseArchetypeTuple('A+B+C+D')).toThrow(/at most 3/i);
  });

  it('expands Cartesian product over requested axes and counts compatibility warnings', () => {
    const entries = expandComponentMatrix({
      classes: ['fighter', 'wizard'],
      levels: [11],
      focus: [['strength', 'constitution']],
      bodyArmor: ['heavy'],
      shield: ['none'],
      weapons: [['greataxe']],
      abilities: ['Brute Force'],
    });
    expect(entries).toHaveLength(2);
    expect(entries[0].selection.baseClass).toBe('fighter');
    expect(entries[0].warningCount).toBe(0);
    expect(entries[1].selection.baseClass).toBe('wizard');
    expect(entries[1].draft.equipment.bodyArmor).toBe('full plate');
    expect(entries[1].draft.equipment.weapons).toEqual(['greataxe']);
  });

  it('rejects matrix expansions exceeding maxCells', () => {
    expect(() =>
      expandComponentMatrix({
        classes: ['fighter', 'wizard'],
        levels: [5, 11],
        bodyArmor: ['none', 'light', 'medium', 'heavy'],
        maxCells: 10,
      }),
    ).toThrow(/exceeding --max-cells/i);
  });

  it('parses CLI flags and formats component list', () => {
    const opts = parseComponentMatrixFlags(
      {
        classes: 'fighter,wizard',
        focus: 'strength,constitution;dexterity,willpower',
        archetypes: 'default,Sentinel+Tactician',
        bodyArmor: 'heavy',
        shield: 'none',
        weapons: 'greataxe;none',
        abilities: 'Brute Force',
        maxCells: 100,
      },
      [11],
    );
    expect(opts.classes).toEqual(['fighter', 'wizard']);
    expect(opts.focus).toEqual([
      ['strength', 'constitution'],
      ['dexterity', 'willpower'],
    ]);
    expect(opts.archetypes).toEqual([[], ['Sentinel', 'Tactician']]);
    expect(opts.weapons).toEqual([['greataxe'], []]);

    const listing = formatComponentList();
    expect(listing).toContain('fighter');
    expect(listing).toContain('Brute Force');
    expect(listing).toContain('generic_spells');
  });
});
