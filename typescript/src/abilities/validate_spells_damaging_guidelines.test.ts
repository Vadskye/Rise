import { describe, expect, it } from 'vitest';
import { validateSpellDesignGuidelines } from './validate_spells';
import { buildSpellProfile } from './spell_profile';
import { calculateExpectedDamageRank } from './expected_damage_rank';
import { makeMockSpell } from './validate_spells_test_helpers';
import { polymorph } from './mystic_spheres/polymorph';
import { pyromancy } from './mystic_spheres/pyromancy';
import { cryomancy } from './mystic_spheres/cryomancy';

describe('Damaging Spell Design Guidelines: calculateExpectedDamageRank', () => {
  it('Range Modifiers (Single Target)', () => {
    const meleeSpell = makeMockSpell({
      name: 'Melee Strike',
      rank: 2,
      attack: {
        hit: '\\damagerankfour.',
        targeting: 'Make an attack vs. Fortitude against one adjacent creature.',
      },
    });
    const shortSpell = makeMockSpell({
      name: 'Short Blast',
      rank: 2,
      attack: {
        hit: '\\damagerankthree.',
        targeting: 'Make an attack vs. Fortitude against one creature within \\shortrange.',
      },
    });
    const medSpell = makeMockSpell({
      name: 'Med Blast',
      rank: 2,
      attack: {
        hit: '\\damageranktwo.',
        targeting: 'Make an attack vs. Fortitude against one creature within \\medrange.',
      },
    });
    const longSpell = makeMockSpell({
      name: 'Long Blast',
      rank: 2,
      attack: {
        hit: '\\damagerankone.',
        targeting: 'Make an attack vs. Fortitude against one creature within \\longrange.',
      },
    });
    const distSpell = makeMockSpell({
      name: 'Distant Blast',
      rank: 2,
      attack: {
        hit: '\\damagerankzero.',
        targeting: 'Make an attack vs. Fortitude against one creature within \\distrange.',
      },
    });

    expect(
      calculateExpectedDamageRank(buildSpellProfile(meleeSpell, 'Pyromancy'))?.expectedDamageRank,
    ).toBe(4);
    expect(
      calculateExpectedDamageRank(buildSpellProfile(shortSpell, 'Pyromancy'))?.expectedDamageRank,
    ).toBe(3);
    expect(
      calculateExpectedDamageRank(buildSpellProfile(medSpell, 'Pyromancy'))?.expectedDamageRank,
    ).toBe(2);
    expect(
      calculateExpectedDamageRank(buildSpellProfile(longSpell, 'Pyromancy'))?.expectedDamageRank,
    ).toBe(1);
    expect(
      calculateExpectedDamageRank(buildSpellProfile(distSpell, 'Pyromancy'))?.expectedDamageRank,
    ).toBe(0);
  });

  it('Reflex Defense Penalty on Single Target', () => {
    const fortSpell = makeMockSpell({
      name: 'Fort Attack',
      rank: 3,
      attack: {
        hit: '\\damagerankfour.',
        targeting: 'Make an attack vs. Fortitude against one creature within \\shortrange.',
      },
    });
    const reflexSpell = makeMockSpell({
      name: 'Reflex Attack',
      rank: 3,
      attack: {
        hit: '\\damagerankthree.',
        targeting: 'Make an attack vs. Reflex against one creature within \\shortrange.',
      },
    });

    expect(
      calculateExpectedDamageRank(buildSpellProfile(fortSpell, 'Pyromancy'))?.expectedDamageRank,
    ).toBe(4);
    expect(
      calculateExpectedDamageRank(buildSpellProfile(reflexSpell, 'Pyromancy'))?.expectedDamageRank,
    ).toBe(3);
  });

  it('Area Ranks and Modifiers', () => {
    const smallCone = makeMockSpell({
      name: 'Small Cone',
      rank: 3,
      attack: {
        hit: '\\damagerankfour.',
        targeting:
          'Make an attack vs. Fortitude against everything in a \\smallarea cone from you.',
      },
    });
    const medCone = makeMockSpell({
      name: 'Med Cone',
      rank: 3,
      attack: {
        hit: '\\damageranktwo.',
        targeting: 'Make an attack vs. Fortitude against everything in a \\medarea cone from you.',
      },
    });
    const largeCone = makeMockSpell({
      name: 'Large Cone',
      rank: 3,
      attack: {
        hit: '\\damagerankone.',
        targeting:
          'Make an attack vs. Fortitude against everything in a \\largearea cone from you.',
      },
    });

    expect(
      calculateExpectedDamageRank(buildSpellProfile(smallCone, 'Pyromancy'))?.expectedDamageRank,
    ).toBe(4);
    expect(
      calculateExpectedDamageRank(buildSpellProfile(medCone, 'Pyromancy'))?.expectedDamageRank,
    ).toBe(2);
    expect(
      calculateExpectedDamageRank(buildSpellProfile(largeCone, 'Pyromancy'))?.expectedDamageRank,
    ).toBe(1);
  });

  it('Bonus Modifiers (Double Defense, Accuracy Penalties, Self-Hit)', () => {
    const doubleDefenseSpell = makeMockSpell({
      name: 'Double Defense',
      rank: 3,
      attack: {
        hit: '\\damagerankfour.',
        targeting: 'Make an attack vs. Armor and Reflex against one creature within \\medrange.',
      },
    });
    const minus4AccuracySpell = makeMockSpell({
      name: 'Disintegrate Mock',
      rank: 4,
      attack: {
        hit: '\\damageranksix.',
        targeting:
          'Make an attack vs. Fortitude with a \\minus4 accuracy penalty against something within \\medrange.',
      },
    });

    expect(
      calculateExpectedDamageRank(buildSpellProfile(doubleDefenseSpell, 'Pyromancy'))
        ?.expectedDamageRank,
    ).toBe(4);
    expect(
      calculateExpectedDamageRank(buildSpellProfile(minus4AccuracySpell, 'Pyromancy'))
        ?.expectedDamageRank,
    ).toBe(6);
  });

  it('Effect Modifiers (Injury-Only Double Damage, DoT, Debuffs)', () => {
    const injuryDoubleDamageSpell = makeMockSpell({
      name: 'Bloody Strike Mock',
      rank: 3,
      attack: {
        hit: '\\damagerankfour.',
        injury: 'The target takes \\damagerankfour at the end of its next turn.',
        targeting: 'Make an attack vs. Armor against an adjacent creature.',
      },
    });
    const debuffSpell = makeMockSpell({
      name: 'Slow Strike',
      rank: 3,
      attack: {
        hit: '\\damagerankfour, and the target is \\slowed as a condition.',
        targeting: 'Make an attack vs. Fortitude against one creature within \\shortrange.',
      },
    });

    // Melee (+2) - InjuryDoubleDamage (-1) = +1 -> 3 + 1 = 4
    expect(
      calculateExpectedDamageRank(buildSpellProfile(injuryDoubleDamageSpell, 'Pyromancy'))
        ?.expectedDamageRank,
    ).toBe(4);
    // Short (+1) - Debuff (-1) = 0 -> 3 + 0 = 3 (if hit is dr4, expected is dr3)
    expect(
      calculateExpectedDamageRank(buildSpellProfile(debuffSpell, 'Pyromancy'))?.expectedDamageRank,
    ).toBe(3);
  });

  it('Verifies benchmark spells validate cleanly', () => {
    const polymorphIssues = validateSpellDesignGuidelines([polymorph]);
    expect(
      polymorphIssues.find((i) => i.spellName === 'Disintegrate'),
      'Disintegrate should adhere to design guidelines (dr6)',
    ).toBeFalsy();

    const pyromancyIssues = validateSpellDesignGuidelines([pyromancy]);
    expect(
      pyromancyIssues.find((i) => i.spellName === 'Fireball'),
      'Fireball should adhere to design guidelines (dr3)',
    ).toBeFalsy();
    expect(
      pyromancyIssues.find((i) => i.spellName === 'Burning Grasp'),
      'Burning Grasp should adhere to design guidelines (dr1)',
    ).toBeFalsy();

    const cryomancyIssues = validateSpellDesignGuidelines([cryomancy]);
    expect(
      cryomancyIssues.find((i) => i.spellName === 'Cone of Cold'),
      'Cone of Cold should adhere to design guidelines (dr1)',
    ).toBeFalsy();
  });
});
