import { describe, expect, it } from 'vitest';
import { buildSpellProfile, parseMaxTargets } from './spell_profile';
import { SpellDefinition } from './active_abilities';

describe('buildSpellProfile', () => {
  it('should parse double action, defense, range, area, conditions, damage, and cost', () => {
    const mockSpell: SpellDefinition = {
      name: 'Test Spell',
      rank: 2,
      roles: ['burst', 'maim'],
      cost: 'One ice crystal.',
      attack: {
        hit: '\\damagerankfive, and the target is \\slowed.',
        targeting:
          'During your next turn, you can spend a \\glossterm{standard action} to make an attack vs. Fortitude against something within \\shortrange.',
      },
    };

    const profile = buildSpellProfile(mockSpell, 'Cryomancy');
    expect(profile.name).toBe('Test Spell');
    expect(profile.sphereName).toBe('Cryomancy');
    expect(profile.rank).toBe(2);
    expect(profile.isDoubleAction).toBe(true);
    expect(profile.isNonAction).toBe(false);
    expect(profile.range).toBe('short');
    expect(profile.defenses).toEqual(['fortitude']);
    expect(profile.area).toBe('single');
    expect(profile.areaSize).toBe('none');
    expect(profile.maxDamageRank).toBe(5);
    expect(profile.unconditionalDamageRank).toBe(5);
    expect(profile.isLowPower).toBe(false);
    expect(profile.appliedEffects).toEqual(['slowed']);
    expect(profile.accuracyModifier).toBe(0);
    expect(profile.specialRequirements).toEqual([]);
    expect(profile.isDelayed).toBe(true);
    expect(profile.hasCost).toBe(true);
    expect(profile.roles).toEqual(['burst', 'maim']);
    expect(profile.healingRank).toBe(null);
    expect(profile.areaGrows).toBe(false);
  });

  it('should parse isNonAction correctly for standard, reactive, and minor action spells', () => {
    const standardSpell: SpellDefinition = {
      name: 'Standard Attack',
      rank: 1,
      roles: ['burst'],
      attack: {
        hit: '\\damagerankone.',
        targeting: 'Make an attack vs. Armor against something within \\shortrange.',
      },
    };
    const reactiveSpell: SpellDefinition = {
      name: 'Reactive Attack',
      rank: 1,
      roles: ['burst'],
      attack: {
        hit: '\\damagerankone.',
        targeting: 'Make a reactive attack vs. Armor against something that moves.',
      },
    };
    const minorActionSpell: SpellDefinition = {
      name: 'Minor Action Attack',
      rank: 1,
      roles: ['burst'],
      attack: {
        hit: '\\damagerankone.',
        targeting: 'As a \\glossterm{minor action}, you can make an attack vs. Armor.',
      },
    };

    expect(buildSpellProfile(standardSpell, 'Cryomancy').isNonAction).toBe(false);
    expect(buildSpellProfile(reactiveSpell, 'Cryomancy').isNonAction).toBe(true);
    expect(buildSpellProfile(minorActionSpell, 'Cryomancy').isNonAction).toBe(true);
  });

  it('should resolve functionsLike spells recursively and set hasAttack accurately', () => {
    // Utility / non-attack spells
    const fabricateTrinket = buildSpellProfile(
      {
        name: 'Greater Fabricate Trinket',
        rank: 4,
        roles: ['narrative'],
        functionsLike: {
          name: 'fabricate trinket',
          exceptThat: 'the maximum size of the object increases to Small.',
        },
      },
      'Fabrication',
    );
    expect(
      fabricateTrinket.hasAttack,
      'Non-attack functionsLike spell should have hasAttack = false',
    ).toBe(false);

    const restorativeWater = buildSpellProfile(
      {
        name: 'Greater Restorative Water',
        rank: 4,
        roles: ['healing'],
        functionsLike: {
          name: 'restorative water',
          exceptThat: 'the healing increases to 7d8.',
        },
      },
      'Aquamancy',
    );
    expect(
      restorativeWater.hasAttack,
      'Greater Restorative Water should have hasAttack = false',
    ).toBe(false);

    // Attack spell with functionsLike
    const mightyElectrocute = buildSpellProfile(
      {
        name: 'Mighty Electrocute',
        rank: 7,
        roles: ['burst'],
        functionsLike: {
          name: 'electrocute',
          exceptThat: 'the damage increases to \\damageranknine.',
        },
      },
      'Electromancy',
    );
    expect(
      mightyElectrocute.hasAttack,
      'Attack functionsLike spell should have hasAttack = true',
    ).toBe(true);
    expect(
      mightyElectrocute.maxDamageRank,
      'Max damage rank should be updated from exceptThat',
    ).toBe(9);
    expect(
      mightyElectrocute.unconditionalDamageRank,
      'Unconditional damage rank should be updated from exceptThat',
    ).toBe(9);
    expect(mightyElectrocute.defenses, 'Defenses should be inherited from base').toEqual([
      'fortitude',
    ]);
    expect(mightyElectrocute.range, 'Range should be inherited from base').toBe('short');
  });

  it('should parse unconditionalDamageRank, maxDamageRank, and hasDoT accurately', () => {
    // Unconditional burst attack
    const fleshspike = buildSpellProfile(
      {
        name: 'Fleshspike',
        rank: 1,
        roles: ['burst'],
        attack: {
          hit: '\\damagerankthree.',
          targeting: 'Make an attack vs. Armor against an adjacent creature.',
        },
      },
      'Polymorph',
    );
    expect(fleshspike.unconditionalDamageRank).toBe(3);
    expect(fleshspike.maxDamageRank).toBe(3);
    expect(fleshspike.hasDoT).toBe(false);

    // Conditional injury execute attack
    const bleed = buildSpellProfile(
      {
        name: 'Bleed',
        rank: 1,
        roles: ['burn', 'execute'],
        attack: {
          hit: '\\damagerankone.',
          injury: 'The target \\briefly \\debuff{bleeds} for \\damagerankone.',
          targeting: 'Make an attack vs. Fortitude against one creature within \\shortrange.',
        },
      },
      'Polymorph',
    );
    expect(bleed.unconditionalDamageRank).toBe(1);
    expect(bleed.maxDamageRank).toBe(3);
    expect(bleed.hasDoT).toBe(true);
    expect(bleed.appliedEffects).toEqual([]);

    // Split hit + DoT attack
    const causticGrasp = buildSpellProfile(
      {
        name: 'Caustic Grasp',
        rank: 1,
        roles: ['burn'],
        attack: {
          hit: '\\damagerankone. The target also \\briefly \\debuff{corrodes} for \\damagerankone.',
          targeting: 'Make an attack vs. Fortitude against something you touch.',
        },
      },
      'Toxicology',
    );
    expect(causticGrasp.unconditionalDamageRank).toBe(3);
    expect(causticGrasp.maxDamageRank).toBe(3);
    expect(causticGrasp.hasDoT).toBe(true);
    expect(causticGrasp.appliedEffects).toEqual([]);
  });
});

describe('parseMaxTargets', () => {
  const testCases = [
    // Standard single target
    { input: 'Make an attack vs. Fortitude against one creature within range.', expected: 1 },
    { input: 'Make an attack against a creature.', expected: 1 },
    { input: 'against one creature', expected: 1 },
    { input: 'against a creature', expected: 1 },

    // Simple multi-target (numbers as words)
    { input: 'against up to two creatures', expected: 2 },
    { input: 'against up to three targets', expected: 3 },
    { input: 'against up to four enemies', expected: 4 },
    { input: 'against up to five allies', expected: 5 },
    { input: 'against up to ten targets', expected: 10 },

    // Simple multi-target (digits)
    { input: 'against up to 2 creatures', expected: 2 },
    { input: 'against up to 3 targets', expected: 3 },
    { input: 'against up to 5 enemies', expected: 5 },
    { input: 'against up to 10 targets', expected: 10 },

    // Non-matching / Default case
    { input: 'against all enemies', expected: 1 },
    { input: 'against each target', expected: 1 },
    { input: 'against a given target', expected: 1 },
    { input: 'no target description', expected: 1 },

    // Modified targets (sizes, keywords)
    { input: 'up to two Huge or smaller creatures', expected: 2 },
    { input: 'up to three Large or smaller creatures', expected: 3 },
    { input: 'against two Large or smaller creatures', expected: 2 },
    { input: 'against one Large or smaller creature', expected: 1 },
    { input: 'up to two Huge or smaller creature', expected: 2 },
    { input: 'against up to two grounded creatures', expected: 2 },
    { input: 'against up to three different targets', expected: 3 },

    // Other modifier words
    { input: 'against up to three humanoid creatures', expected: 3 },
    { input: 'up to 8 additional targets', expected: 8 },
    { input: 'against up to two Huge or smaller humanoid creatures', expected: 2 },
  ];

  for (const { input, expected } of testCases) {
    it(`should parse "${input}" as ${expected} targets`, () => {
      expect(parseMaxTargets(input)).toBe(expected);
    });
  }
});
