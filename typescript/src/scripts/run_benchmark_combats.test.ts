import { describe, expect, it } from 'vitest';
import {
  extractComponentCliFlags,
  formatComponentList,
  hasComponentCombinationFlag,
  parseArchetypeTuple,
  parseCombatState,
  parseComponentCombinationFlags,
  parseLevelsCsv,
  resolveLevelsFromCli,
} from '@src/builds/component_cli_args';
import { parseBenchmarkSort, parseEncounterKind, parseMonsterRoles } from './run_benchmark_combats';

describe('run_benchmark_combats CLI parsers', () => {
  it('parses encounter kinds case-insensitively and rejects invalid names', () => {
    expect(parseEncounterKind('average_stock')).toBe('average_stock');
    expect(parseEncounterKind('std_monsters')).toBe('std_monsters');
    expect(parseEncounterKind('non_elite_squad')).toBe('non_elite_squad');
    expect(parseEncounterKind('  SOLO_ELITE ')).toBe('solo_elite');
    expect(() => parseEncounterKind('boss_rush')).toThrow(
      /average_stock, std_monsters, non_elite_squad, solo_elite/i,
    );
  });

  it('parses monster roles case-insensitively and rejects invalid names', () => {
    expect(parseMonsterRoles('all')).toEqual([
      'brute',
      'leader',
      'skirmisher',
      'sniper',
      'warrior',
    ]);
    expect(parseMonsterRoles('  Brute ')).toEqual(['brute']);
    expect(() => parseMonsterRoles('boss')).toThrow(
      /all, brute, leader, skirmisher, sniper, warrior/i,
    );
  });

  it('parses benchmark sort keys case-insensitively and rejects invalid keys', () => {
    expect(parseBenchmarkSort('build')).toBe('build');
    expect(parseBenchmarkSort(' DPR ')).toBe('dpr');
    expect(parseBenchmarkSort('winrate')).toBe('winrate');
    expect(parseBenchmarkSort('Accuracy')).toBe('accuracy');
    expect(parseBenchmarkSort('CV')).toBe('cv');
    expect(() => parseBenchmarkSort('turns')).toThrow(/Invalid --sort value: "turns"/);
  });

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

  it('detects whether any component combination flag is set', () => {
    expect(hasComponentCombinationFlag({})).toBe(false);
    expect(hasComponentCombinationFlag({ classes: 'fighter' })).toBe(true);
    expect(hasComponentCombinationFlag({ attributes: 'strength,constitution' })).toBe(true);
    expect(hasComponentCombinationFlag({ weapons: 'all' })).toBe(true);
  });

  it('parses component combination flags and maps attributes/maxCombinations', () => {
    const opts = parseComponentCombinationFlags(
      {
        classes: 'fighter,wizard',
        attributes: 'strength,constitution;dexterity,willpower',
        archetypes: 'default,Sentinel+Tactician',
        bodyArmor: 'heavy',
        shield: 'none',
        weapons: 'greataxe;none',
        abilities: 'Brute Force',
        maxCombinations: 100,
      },
      [11],
    );
    expect(opts.classes).toEqual(['fighter', 'wizard']);
    expect(opts.focusAttributes).toEqual([
      ['strength', 'constitution'],
      ['dexterity', 'willpower'],
    ]);
    expect(opts.archetypes).toEqual([[], ['Sentinel', 'Tactician']]);
    expect(opts.weapons).toEqual([{ weapons: ['greataxe'] }, { weapons: [] }]);
    expect(opts.maxCombinations).toBe(100);

    expect(() => parseComponentCombinationFlags({ attributes: '  ;  ' }, [11])).toThrow(
      /Invalid --attributes value/i,
    );
  });

  it('expands "all" for supported flags including --feats "all"', () => {
    const allClasses = parseComponentCombinationFlags({ classes: 'all' }, [11]);
    expect(allClasses.classes).toHaveLength(11);

    const allAttributes = parseComponentCombinationFlags({ attributes: 'all' }, [11]);
    expect(allAttributes.focusAttributes).toHaveLength(15);

    const allArmor = parseComponentCombinationFlags({ bodyArmor: 'all', shield: 'all' }, [11]);
    expect(allArmor.bodyArmor).toEqual(['none', 'light', 'medium', 'heavy']);
    expect(allArmor.shield).toEqual(['none', 'light', 'medium', 'heavy']);

    const allAbilities = parseComponentCombinationFlags({ abilities: 'all' }, [11]);
    expect(allAbilities.abilities).toHaveLength(32);
    expect(allAbilities.abilities).toContain('generic_spells');
    expect(allAbilities.abilities).not.toContain('none');

    const allArchetypes = parseComponentCombinationFlags(
      { classes: 'fighter,wizard', archetypes: 'all' },
      [11],
    );
    expect(allArchetypes.archetypes).toBe('all');

    const allWeapons = parseComponentCombinationFlags({ classes: 'fighter', weapons: 'all' }, [11]);
    expect(allWeapons.weapons).toHaveLength(11);
    expect(allWeapons.weapons!.some((w) => w.group === 'Axes')).toBe(true);

    const allFeats = parseComponentCombinationFlags({ feats: 'all' }, [11]);
    expect(allFeats.feats).toHaveLength(89);
  });

  it('resolves individual weapon groups mixed with direct weapons and none', () => {
    const opts = parseComponentCombinationFlags(
      { classes: 'fighter', weapons: 'clublike;axes;greataxe;none' },
      [11],
    );
    expect(opts.weapons).toHaveLength(4);
    expect(opts.weapons![0].group).toBe('Club-like weapons');
    expect(opts.weapons![0].weapons.length).toBeGreaterThan(0);
    expect(opts.weapons![1].group).toBe('Axes');
    expect(opts.weapons![1].weapons).toContain('greataxe');
    expect(opts.weapons![2]).toEqual({ weapons: ['greataxe'] });
    expect(opts.weapons![3]).toEqual({ weapons: [] });
  });

  it('formats component list with classes, styles, weapon groups, and generic_spells', () => {
    const listing = formatComponentList();
    expect(listing).toContain('fighter');
    expect(listing).toContain('Brute Force');
    expect(listing).toContain('Club-like weapons');
    expect(listing).toContain('generic_spells');
  });

  it('parses comma-separated positive integer levels and rejects invalid values', () => {
    expect(parseLevelsCsv('5, 11, 17')).toEqual([5, 11, 17]);
    expect(() => parseLevelsCsv('0, -1, abc')).toThrow(/Invalid --levels value/i);
  });

  it('supports singular and plural component flag aliases and rejects conflicting pairs', () => {
    expect(resolveLevelsFromCli({ level: '11' })).toEqual([11]);
    expect(resolveLevelsFromCli({ levels: '5,11' })).toEqual([5, 11]);
    expect(() => resolveLevelsFromCli({ level: '5', levels: '11' })).toThrow(
      /Cannot specify both --level and --levels/,
    );

    const flags = extractComponentCliFlags({
      class: 'fighter',
      attribute: 'strength,constitution',
      archetype: 'Sentinel',
      weapon: 'greataxe',
      ability: 'Brute Force',
      feat: 'Power Attack',
      maxCombinations: '50',
    });
    expect(flags).toEqual({
      classes: 'fighter',
      attributes: 'strength,constitution',
      archetypes: 'Sentinel',
      isolateArchetypes: undefined,
      bodyArmor: undefined,
      shield: undefined,
      weapons: 'greataxe',
      abilities: 'Brute Force',
      feats: 'Power Attack',
      maxCombinations: 50,
    });

    expect(() => extractComponentCliFlags({ class: 'fighter', classes: 'wizard' })).toThrow(
      /Cannot specify both --class and --classes/,
    );
  });

  it('extracts and parses isolateArchetypes flag', () => {
    const flags = extractComponentCliFlags({ archetype: 'Sentinel', isolateArchetypes: true });
    expect(flags.isolateArchetypes).toBe(true);

    const opts = parseComponentCombinationFlags(flags, [12]);
    expect(opts.isolateArchetypes).toBe(true);

    const disabledOpts = parseComponentCombinationFlags(
      extractComponentCliFlags({ archetype: 'Sentinel', isolateArchetypes: false }),
      [12],
    );
    expect(disabledOpts.isolateArchetypes).toBeUndefined();
  });

  it('parses combatState values and rejects invalid states', () => {
    expect(parseCombatState('baseline')).toBe('baseline');
    expect(parseCombatState('in_combat')).toBe('in_combat');
    expect(parseCombatState('  baseline  ')).toBe('baseline');
    expect(() => parseCombatState('invalid')).toThrow(/Invalid --combat-state/i);
  });
});
