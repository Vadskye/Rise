import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { spellScaling } from './spell_scaling';
import { ActiveAbility } from '@src/abilities';

let warnSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('spellScaling', () => {
  it('should return null if spell.scaling is null', () => {
    const spell: Partial<ActiveAbility> = {
      scaling: undefined,
    };
    expect(spellScaling(spell as ActiveAbility)).toBe(null);
    expect(warnSpy.mock.calls).toStrictEqual([]);
  });

  it('should warn if spell contains damage value but is missing scaling', () => {
    const spell: Partial<ActiveAbility> = {
      name: 'Unscaled Firebolt',
      rank: 1,
      effect: '\\damagerankone',
    };
    expect(spellScaling(spell as ActiveAbility)).toBe(null);
    expect(warnSpy.mock.calls).toStrictEqual([
      ['Spell Unscaled Firebolt deals damage, but is missing scaling.'],
    ]);
  });

  it('should warn if functionsLike spell contains damage value but is missing scaling', () => {
    const spell: Partial<ActiveAbility> = {
      name: 'Mighty Mystic Backlash',
      rank: 5,
      functionsLike: {
        name: 'mystic backlash',
        exceptThat: 'the damage increases to \\damageranksix.',
      },
    };
    expect(spellScaling(spell as ActiveAbility)).toBe(null);
    expect(warnSpy.mock.calls).toStrictEqual([
      ['Spell Mighty Mystic Backlash deals damage, but is missing scaling.'],
    ]);
  });

  it('should return null if spell.rank is at least 7', () => {
    const spell: Partial<ActiveAbility> = {
      scaling: 'accuracy',
      rank: 7,
    };
    expect(spellScaling(spell as ActiveAbility)).toBe(null);
  });

  describe('accuracy scaling', () => {
    it('works for spell.attack', () => {
      const spell: Partial<ActiveAbility> = {
        name: 'Test Spell',
        scaling: 'accuracy',
        rank: 1,
        attack: { hit: 'deals damage', targeting: 'target' },
      };
      expect(spellScaling(spell as ActiveAbility)).toBe(
        "The attack's \\glossterm{accuracy} increases by +1 for each rank beyond 1.",
      );
      expect(warnSpy.mock.calls).toStrictEqual([]);
    });

    it('works for spell.functionsLike', () => {
      const spell: Partial<ActiveAbility> = {
        name: 'Test Spell',
        scaling: 'accuracy',
        rank: 1,
        functionsLike: { name: 'other spell' },
      };
      expect(spellScaling(spell as ActiveAbility)).toBe(
        "The attack's \\glossterm{accuracy} increases by +1 for each rank beyond 1.",
      );
      expect(warnSpy.mock.calls).toStrictEqual([]);
    });

    it('should warn if there is neither spell.attack nor spell.functionsLike', () => {
      const spell: Partial<ActiveAbility> = {
        name: 'Test Spell',
        scaling: 'accuracy',
        rank: 1,
      };
      expect(spellScaling(spell as ActiveAbility)).toBe(
        "The attack's \\glossterm{accuracy} increases by +1 for each rank beyond 1.",
      );
      expect(warnSpy.mock.calls).toStrictEqual([
        ['Spell Test Spell has accuracy scaling, but does not make an attack.'],
      ]);
    });

    it('should warn if spell contains damage value', () => {
      const spell: Partial<ActiveAbility> = {
        name: 'Test Spell',
        scaling: 'accuracy',
        rank: 1,
        effect: 'damagerankone',
        attack: { hit: 'deals damage', targeting: 'target' },
      };
      spellScaling(spell as ActiveAbility);
      expect(warnSpy.mock.calls).toStrictEqual([
        ['Spell Test Spell has accuracy scaling, but should probably have damage scaling'],
      ]);
    });
  });

  describe('double accuracy scaling', () => {
    it('works for spell.attack', () => {
      const spell: Partial<ActiveAbility> = {
        name: 'Test Spell',
        scaling: 'double_accuracy',
        rank: 1,
        attack: { hit: 'deals damage', targeting: 'target' },
      };
      expect(spellScaling(spell as ActiveAbility)).toBe(
        "The attack's \\glossterm{accuracy} increases by +2 for each rank beyond 1.",
      );
      expect(warnSpy.mock.calls).toStrictEqual([]);
    });

    it('works for spell.functionsLike', () => {
      const spell: Partial<ActiveAbility> = {
        name: 'Test Spell',
        scaling: 'double_accuracy',
        rank: 1,
        functionsLike: { name: 'other spell' },
      };
      expect(spellScaling(spell as ActiveAbility)).toBe(
        "The attack's \\glossterm{accuracy} increases by +2 for each rank beyond 1.",
      );
      expect(warnSpy.mock.calls).toStrictEqual([]);
    });

    it('should warn if there is neither spell.attack nor spell.functionsLike', () => {
      const spell: Partial<ActiveAbility> = {
        name: 'Test Spell',
        scaling: 'double_accuracy',
        rank: 1,
      };
      expect(spellScaling(spell as ActiveAbility)).toBe(
        "The attack's \\glossterm{accuracy} increases by +2 for each rank beyond 1.",
      );
      expect(warnSpy.mock.calls).toStrictEqual([
        ['Spell Test Spell has double accuracy scaling, but does not make an attack.'],
      ]);
    });

    it('should warn if spell contains damage value', () => {
      const spell: Partial<ActiveAbility> = {
        name: 'Test Spell',
        scaling: 'double_accuracy',
        rank: 1,
        effect: 'damagerankone',
        attack: { hit: 'deals damage', targeting: 'target' },
      };
      spellScaling(spell as ActiveAbility);
      expect(warnSpy.mock.calls).toStrictEqual([
        ['Spell Test Spell has double accuracy scaling, but should probably have damage scaling'],
      ]);
    });
  });

  describe('damage scaling', () => {
    it('should work with damagerankzero through ten', () => {
      const ranks = [
        ['damagerankzero', '1'],
        ['damagerankone', '2'],
        ['damageranktwo', '1d6'],
        ['damagerankthree', '1d6'],
        ['damagerankfour', '2d6'],
        ['damagerankfive', '2d6'],
        ['damageranksix', '2d6'],
        ['damagerankseven', '2d8'],
        ['damagerankeight', '2d10'],
        ['damageranknine', '4d6'],
        ['damagerankten', '4d8'],
      ];
      for (const [rankStr, expectedVal] of ranks) {
        const spell: Partial<ActiveAbility> = {
          name: 'Test Spell',
          scaling: 'damage',
          rank: 1,
          effect: rankStr,
        };
        expect(spellScaling(spell as ActiveAbility)).toBe(
          `The damage increases by ${expectedVal} for each rank beyond 1.`,
        );
      }
      expect(warnSpy.mock.calls).toStrictEqual([]);
    });

    it('should work with damagerankzerolow through tenlow', () => {
      const ranks = [
        ['damagerankzerolow', '2'],
        ['damagerankonelow', '3'],
        ['damageranktwolow', '1d8'],
        ['damagerankthreelow', '1d8'],
        ['damagerankfourlow', '2d6'],
        ['damagerankfivelow', '3d6'],
        ['damageranksixlow', '3d10'],
        ['damageranksevenlow', '4d10'],
        ['damagerankeightlow', '5d10'],
        ['damagerankninelow', '6d10'],
        ['damageranktenlow', '8d10'],
      ];
      for (const [rankStr, expectedVal] of ranks) {
        const spell: Partial<ActiveAbility> = {
          name: 'Test Spell',
          scaling: 'damage',
          rank: 1,
          effect: rankStr,
        };
        expect(spellScaling(spell as ActiveAbility)).toBe(
          `The damage increases by ${expectedVal} for each rank beyond 1.`,
        );
      }
      expect(warnSpy.mock.calls).toStrictEqual([]);
    });

    it('should handle strike damage scaling', () => {
      const singleStrikeSpell: Partial<ActiveAbility> = {
        name: 'Single Strike Spell',
        scaling: 'damage',
        rank: 2,
        effect: 'Make a \\glossterm{mundane} melee \\glossterm{strike}.',
      };
      expect(spellScaling(singleStrikeSpell as ActiveAbility)).toBe(
        'The strike deals 2 \\glossterm{extra damage} for each rank beyond 2.',
      );

      const multiStrikeSpell: Partial<ActiveAbility> = {
        name: 'Multi Strike Spell',
        scaling: 'damage',
        rank: 5,
        effect: 'Make two \\glossterm{mundane} \\glossterm{strikes}.',
      };
      expect(spellScaling(multiStrikeSpell as ActiveAbility)).toBe(
        'Each strike deals 2 \\glossterm{extra damage} for each rank beyond 5.',
      );
      expect(warnSpy.mock.calls).toStrictEqual([]);
    });

    it('should scale maneuver damage using one damage rank lower', () => {
      const groundStomp: Partial<ActiveAbility> = {
        name: 'Ground Stomp',
        kind: 'maneuver',
        scaling: 'damage',
        rank: 1,
        attack: { hit: '\\damageranktwo.', targeting: 'target' },
      };
      expect(spellScaling(groundStomp as ActiveAbility)).toBe(
        'The damage increases by 2 for each rank beyond 1.',
      );

      const healingManeuver: Partial<ActiveAbility> = {
        name: 'Second Wind',
        kind: 'maneuver',
        scaling: 'healing',
        rank: 3,
        effect: 'You regain \\hprankthree.',
      };
      expect(spellScaling(healingManeuver as ActiveAbility)).toBe(
        'The healing increases by 1d6 for each rank beyond 3.',
      );
      expect(warnSpy.mock.calls).toStrictEqual([]);
    });

    it('should infer one-rank-lower damage scaling for non-strike maneuvers using damagerank without explicit scaling', () => {
      const groundStomp: Partial<ActiveAbility> = {
        name: 'Ground Stomp',
        kind: 'maneuver',
        rank: 1,
        attack: { hit: '\\damageranktwo.', targeting: 'target' },
      };
      expect(spellScaling(groundStomp as ActiveAbility)).toBe(
        'The damage increases by 2 for each rank beyond 1.',
      );

      const sweepAndSlam: Partial<ActiveAbility> = {
        name: 'Sweep and Slam',
        kind: 'maneuver',
        rank: 3,
        functionsLike: {
          abilityType: 'ability',
          name: 'trip',
          exceptThat: 'the target also takes \\damagerankthree.',
        },
      };
      expect(spellScaling(sweepAndSlam as ActiveAbility)).toBe(
        'The damage increases by 1d6 for each rank beyond 3.',
      );

      const strikeWithDamageRank: Partial<ActiveAbility> = {
        name: 'Aftershock',
        kind: 'maneuver',
        rank: 3,
        effect: 'Make a \\glossterm{strike}. A rumbling creature takes \\damagerankone.',
      };
      expect(spellScaling(strikeWithDamageRank as ActiveAbility)).toBe(null);
      expect(warnSpy.mock.calls).toStrictEqual([
        ['Spell Aftershock deals damage, but is missing scaling.'],
      ]);
    });

    it('should warn if unable to calculate damage scaling', () => {
      const spell: Partial<ActiveAbility> = {
        name: 'Test Spell',
        scaling: 'damage',
        rank: 1,
        effect: 'no damage rank here',
      };
      expect(spellScaling(spell as ActiveAbility)).toBe(
        'The damage increases by undefined for each rank beyond 1.',
      );
      expect(warnSpy.mock.calls).toStrictEqual([
        ['Unable to calculate damage scaling for Test Spell'],
      ]);
    });
  });

  describe('healing scaling', () => {
    it('should work with hprankzero through ten', () => {
      const ranks = [
        ['hprankzero', '1'],
        ['hprankone', '2'],
        ['hpranktwo', '1d6'],
        ['hprankthree', '1d6'],
        ['hprankfour', '2d6'],
        ['hprankfive', '2d6'],
        ['hpranksix', '2d6'],
        ['hprankseven', '2d8'],
        ['hprankeight', '2d10'],
        ['hpranknine', '4d6'],
        ['hprankten', '4d8'],
      ];
      for (const [rankStr, expectedVal] of ranks) {
        const spell: Partial<ActiveAbility> = {
          name: 'Test Spell',
          scaling: 'healing',
          rank: 1,
          effect: rankStr,
        };
        expect(spellScaling(spell as ActiveAbility)).toBe(
          `The healing increases by ${expectedVal} for each rank beyond 1.`,
        );
      }
    });

    it('should work with hprankzerolow through tenlow', () => {
      const ranks = [
        ['hprankzerolow', '2'],
        ['hprankonelow', '3'],
        ['hpranktwolow', '1d8'],
        ['hprankthreelow', '1d8'],
        ['hprankfourlow', '2d6'],
        ['hprankfivelow', '3d6'],
        ['hpranksixlow', '3d10'],
        ['hpranksevenlow', '4d10'],
        ['hprankeightlow', '5d10'],
        ['hprankninelow', '6d10'],
        ['hpranktenlow', '8d10'],
      ];
      for (const [rankStr, expectedVal] of ranks) {
        const spell: Partial<ActiveAbility> = {
          name: 'Test Spell',
          scaling: 'healing',
          rank: 1,
          effect: rankStr,
        };
        expect(spellScaling(spell as ActiveAbility)).toBe(
          `The healing increases by ${expectedVal} for each rank beyond 1.`,
        );
      }
    });

    it('should warn if unable to calculate healing scaling', () => {
      const spell: Partial<ActiveAbility> = {
        name: 'Test Spell',
        scaling: 'healing',
        rank: 1,
        effect: 'no healing rank here',
      };
      expect(spellScaling(spell as ActiveAbility)).toBe(
        'The healing increases by undefined for each rank beyond 1.',
      );
      expect(warnSpy.mock.calls).toStrictEqual([
        ['Unable to calculate healing scaling for Test Spell'],
      ]);
    });
  });

  describe('special scaling', () => {
    it('should return special text if spell.scaling.special is defined', () => {
      const spell: Partial<ActiveAbility> = {
        scaling: { special: 'Special scaling text.' },
      };
      expect(spellScaling(spell as ActiveAbility)).toBe('Special scaling text.');
      expect(warnSpy.mock.calls).toStrictEqual([]);
    });
  });

  describe('object scaling', () => {
    // TODO: should this warn because the scaling doesn't reach all the way to rank 7?
    it('should format ranks correctly for object scaling', () => {
      const spell: Partial<ActiveAbility> = {
        scaling: {
          3: 'Effect at rank 3',
          5: 'Effect at rank 5',
        },
      };
      expect(spellScaling(spell as ActiveAbility)).toBe(
        '\\rank{3} Effect at rank 3\n\\rank{5} Effect at rank 5',
      );
      expect(warnSpy.mock.calls).toStrictEqual([]);
    });
  });

  describe('unrecognized scaling', () => {
    it('should throw an error for unrecognized scaling type', () => {
      const spell = {
        name: 'Test Spell',
        scaling: true, // Invalid scaling type
      };
      expect(() => Reflect.apply(spellScaling, undefined, [spell])).toThrow(
        new Error("Spell Test Spell has unrecognized scaling: 'true'"),
      );

      expect(warnSpy.mock.calls).toStrictEqual([]);
    });
  });
});
