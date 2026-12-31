import { beforeEach, describe, expect, it } from 'vitest';
import {
  calculateStrikeDamage,
  standardizeModifierSign,
  convertAbilityToMonsterLatex,
  reformatAttackTargeting,
  reformatAsMonsterAbility,
  restructureStrikeAbility,
  reformatAttackConsequences,
  StrikeActiveAbility,
  convertLatexToWebText,
  prepareActiveAbilitiesForWebPreview,
} from './player_abilities';
import { calculateDamage } from '@src/core_mechanics/damage_calculation';
import { ActiveAbility, ActiveAbilityRank, standardizeManeuver } from '@src/abilities';
import { Creature, CreaturePropertyMap } from '@src/character_sheet/creature';
import { RiseWeaponTag } from '@src/character_sheet/rise_data';
import { getManeuverByName } from '@src/abilities/combat_styles';

function createStubCreature(
  props: Partial<CreaturePropertyMap> = {},
  overrides: {
    getRelevantPower?: (isMagical: boolean) => number;
    calculateRank?: () => ActiveAbilityRank;
    getSizeBasedSweepingTag?: () => RiseWeaponTag | null;
  } = {},
): Creature {
  const creature = Creature.new();
  creature.setProperties(props);
  if (overrides.getRelevantPower) {
    creature.getRelevantPower = overrides.getRelevantPower;
  }
  if (overrides.calculateRank) {
    creature.calculateRank = overrides.calculateRank;
  }
  if (overrides.getSizeBasedSweepingTag) {
    creature.getSizeBasedSweepingTag = overrides.getSizeBasedSweepingTag;
  }
  return creature;
}

function makeAbility(overrides: Partial<ActiveAbility>): ActiveAbility {
  return {
    name: 'Test Ability',
    kind: 'maneuver',
    isMagical: false,
    rank: 1,
    roles: [],
    ...overrides,
  };
}

function makeStrikeAbility(
  overrides: Partial<StrikeActiveAbility> & Pick<StrikeActiveAbility, 'weapon' | 'effect'>,
): StrikeActiveAbility {
  return {
    name: 'Test Ability',
    kind: 'maneuver',
    isMagical: false,
    rank: 1,
    roles: [],
    ...overrides,
  };
}

describe('reformatAttackTargeting', () => {
  let simpleCreature: Creature;

  beforeEach(() => {
    simpleCreature = Creature.new();
    simpleCreature.setProperties({
      level: 10,
    });
  });

  function testTargeting(original: string, expected: string) {
    const mockSpell = makeAbility({
      attack: {
        hit: 'stuff',
        targeting: original,
      },
    });
    const reformatted = structuredClone(mockSpell);
    reformatAttackTargeting(simpleCreature, reformatted);
    expect(reformatted.attack).toMatchObject({
      hit: 'stuff',
      targeting: expected,
    });
  }

  describe('Calculating accuracy', () => {
    it('With a numeric accuracy bonus', () => {
      testTargeting(
        `Make an attack vs. Mental with a +4 accuracy bonus against something.`,
        `The $name makes a $accuracy+4 attack vs. Mental against something.`,
      );
    });

    it('With a numeric accuracy penalty', () => {
      testTargeting(
        `Make an attack vs. Mental with a -8 accuracy penalty against something.`,
        `The $name makes a $accuracy-8 attack vs. Mental against something.`,
      );
    });

    it('With a \\plus accuracy bonus', () => {
      testTargeting(
        `Make an attack vs. Mental with a \\plus2 accuracy bonus against something.`,
        `The $name makes a $accuracy+2 attack vs. Mental against something.`,
      );
    });

    it('With a \\minus accuracy penalty', () => {
      testTargeting(
        `Make an attack vs. Mental with a \\minus3 accuracy bonus against something.`,
        `The $name makes a $accuracy-3 attack vs. Mental against something.`,
      );
    });

    it('With a \\glossterm{accuracy} bonus', () => {
      testTargeting(
        `
          Make an attack vs. Mental with a +4 \\glossterm{accuracy} bonus against something.
        `,
        `
          The $name makes a $accuracy+4 attack vs. Mental against something.
        `,
      );
    });

    it('With accuracy scaling', () => {
      const mockSpell = makeAbility({
        attack: {
          hit: 'stuff',
          targeting: 'Make an attack vs. Mental against something.',
        },
        rank: 1,
        scaling: 'accuracy',
      });
      const reformatted = structuredClone(mockSpell);
      reformatAttackTargeting(simpleCreature, reformatted);
      expect(reformatted.attack).toMatchObject({
        hit: 'stuff',
        // 10th level, so rank 4, vs rank 1 spell
        targeting: 'The $name makes a $accuracy+3 attack vs. Mental against something.',
      });
    });
  });
});

it('standardizeModifierSign', () => {
  expect(standardizeModifierSign('-')).toBe('-');
  expect(standardizeModifierSign('\\minus')).toBe('-');
  expect(standardizeModifierSign('+')).toBe('+');
  expect(standardizeModifierSign('\\plus')).toBe('+');
  expect(() => standardizeModifierSign('invalid')).toThrow(
    new Error("Unable to parse LaTeX modifier sign 'invalid'"),
  );
});

describe('calculateStrikeDamage', () => {
  const mockCreature = createStubCreature(
    {},
    {
      getRelevantPower: (isMagical: boolean) => (isMagical ? 4 : 10),
    },
  );

  it('with no damage multiplier', () => {
    const ability = makeAbility({
      weapon: 'bite',
      effect: 'Make a strike.',
    });
    expect(calculateStrikeDamage(mockCreature, ability, false).toString()).toBe('1d8+10');
  });

  it('with double damage multiplier', () => {
    const ability = makeAbility({
      weapon: 'claws',
      effect: 'Make a strike that deals double damage.',
    });
    expect(calculateStrikeDamage(mockCreature, ability, false).toString()).toBe('4d4+10');
  });

  it('with extra damage', () => {
    const ability = makeAbility({
      weapon: 'bite',
      effect: 'Make a strike that deals 7 \\glossterm{extra damage}.',
    });
    expect(calculateStrikeDamage(mockCreature, ability, false).toString()).toBe('1d8+17');
  });

  it('with double weapon damage and extra damage', () => {
    const ability = makeAbility({
      weapon: 'bite',
      effect: 'Make a strike that deals double weapon damage and 13 extra damage.',
    });
    expect(calculateStrikeDamage(mockCreature, ability, false).toString()).toBe('2d8+23');
  });

  it('with triple damage multiplier', () => {
    const ability = makeAbility({
      weapon: 'tentacle',
      effect: 'Make a \\glossterm{strike} that deals triple damage.',
    });
    // Lower because this is a magical strike and tentacle has 0.5 power multiplier
    expect(calculateStrikeDamage(mockCreature, ability, true).toString()).toBe('3d6+6');
  });

  it('with quadruple damage multiplier', () => {
    const ability = makeAbility({
      weapon: 'bite',
      effect: 'Make a \\glossterm{strike} that deals quadruple damage.',
    });
    expect(calculateStrikeDamage(mockCreature, ability, false).toString()).toBe('4d8+40');
  });

  it('with a 8x weapon damage multiplier', () => {
    const ability = makeAbility({
      weapon: 'claws',
      effect: 'Make a \\glossterm{strike} that deals eight times weapon damage.',
    });
    expect(calculateStrikeDamage(mockCreature, ability, false).toString()).toBe('16d4+5');
  });

  it('with a 8x weapon damage multiplier and extra damage', () => {
    const ability = makeAbility({
      weapon: 'claws',
      effect: 'Make a \\glossterm{strike} that deals eight times weapon damage and 3 extra damage.',
    });
    expect(calculateStrikeDamage(mockCreature, ability, false).toString()).toBe('16d4+8');
  });

  it('with a double damage multiplier and extra damage', () => {
    const ability = makeAbility({
      weapon: 'bite',
      effect: 'Make a \\glossterm{strike} that deals double damage and 7 extra damage.',
    });
    expect(calculateStrikeDamage(mockCreature, ability, false).toString()).toBe('2d8+34');
  });

  // Note that ignoring extranous *conditional* text may cause problems, and this test may
  // need to be updated later.
  it('With extraneous text and a double weapon damage multiplier', () => {
    const ability = makeAbility({
      weapon: 'bite',
      effect:
        'Make a strike using exactly one turkey leg wrapped around a longsword that deals double weapon damage if it is Tuesday.',
    });
    expect(calculateStrikeDamage(mockCreature, ability, false).toString()).toBe('2d8+10');
  });

  it('with negative power', () => {
    const creatureWithNegativePower = createStubCreature(
      {},
      {
        getRelevantPower: () => -5,
      },
    );
    const ability = makeAbility({
      weapon: 'bite',
      effect: 'Make a strike.',
    });
    expect(calculateStrikeDamage(creatureWithNegativePower, ability, false).toString()).toBe(
      '1d8-5',
    );
  });

  it('with extra damage equal to power', () => {
    const ability = makeAbility({
      weapon: 'bite',
      effect: 'Make a strike that deals extra damage equal to your power.',
    });
    expect(calculateStrikeDamage(mockCreature, ability, false).toString()).toBe('1d8+20');
  });

  it('with damage scaling and excess rank', () => {
    const rank4Creature = createStubCreature(
      {},
      {
        getRelevantPower: () => 10,
        calculateRank: () => 4,
      },
    );
    const ability = makeAbility({
      rank: 1,
      scaling: 'damage',
      weapon: 'bite',
      effect: 'Make a strike.',
    });
    // bite base 1d8 + 10 power + 2 * (4 - 1) scaling = +16 flat
    expect(calculateStrikeDamage(rank4Creature, ability, false).toString()).toBe('1d8+16');
  });

  it('with damage scaling and global damage multiplier', () => {
    const rank3Creature = createStubCreature(
      {},
      {
        getRelevantPower: () => 10,
        calculateRank: () => 3,
      },
    );
    const ability = makeAbility({
      rank: 1,
      scaling: 'damage',
      weapon: 'bite',
      effect: 'Make a strike that deals double damage.',
    });
    // (10 power + 2 * (3 - 1)) * 2 = 14 * 2 = +28 flat, 2d8 dice
    expect(calculateStrikeDamage(rank3Creature, ability, false).toString()).toBe('2d8+28');
  });

  it('uses the last global and weapon damage multipliers when upgraded by rank clauses', () => {
    const ability = makeAbility({
      weapon: 'fists',
      effect:
        'Make a strike that deals double damage. 5 The strike deals double weapon damage. 6 The strike deals triple weapon damage. 7 The strike deals triple damage.',
    });
    // fists base 2d6 -> 3x weapon = 6d6 -> 3x global = 18d6; power 10 * 0.5 * 3 = 15
    expect(calculateStrikeDamage(mockCreature, ability, false).toString()).toBe('18d6+15');
  });

  it('with weapon dice increments for singular weapons', () => {
    const creatureInc1 = createStubCreature(
      { weapon_dice_increment: 1 },
      { getRelevantPower: () => 10 },
    );
    const creatureInc2 = createStubCreature(
      { weapon_dice_increment: 2 },
      { getRelevantPower: () => 10 },
    );
    const creatureInc3 = createStubCreature(
      { weapon_dice_increment: 3 },
      { getRelevantPower: () => 10 },
    );

    const ability = makeAbility({
      weapon: 'bite',
      effect: 'Make a strike.',
    });

    // Bite is 1d8 base. Inc 1 -> 1d10, Inc 2 -> 2d6, Inc 3 -> 2d8
    expect(calculateStrikeDamage(creatureInc1, ability, false).toString()).toBe('1d10+10');
    expect(calculateStrikeDamage(creatureInc2, ability, false).toString()).toBe('2d6+10');
    expect(calculateStrikeDamage(creatureInc3, ability, false).toString()).toBe('2d8+10');
  });

  it('with weapon dice increments for plural weapons', () => {
    const creatureInc1 = createStubCreature(
      { weapon_dice_increment: 1 },
      { getRelevantPower: () => 10 },
    );
    const creatureInc2 = createStubCreature(
      { weapon_dice_increment: 2 },
      { getRelevantPower: () => 10 },
    );
    const creatureInc3 = createStubCreature(
      { weapon_dice_increment: 3 },
      { getRelevantPower: () => 10 },
    );

    const ability = makeAbility({
      weapon: 'claws',
      effect: 'Make a strike.',
    });

    // Claws is 2d4 base (two 1d4 claws). Power mult is 0.5 -> +5
    // Inc 1: 1d4 -> 1d6, plural 2d6+5
    // Inc 2: 1d4 -> 1d8, plural 2d8+5
    // Inc 3: 1d4 -> 1d10, plural 2d10+5
    expect(calculateStrikeDamage(creatureInc1, ability, false).toString()).toBe('2d6+5');
    expect(calculateStrikeDamage(creatureInc2, ability, false).toString()).toBe('2d8+5');
    expect(calculateStrikeDamage(creatureInc3, ability, false).toString()).toBe('2d10+5');
  });

  it('monster Creature instance automatically scales weapon dice increment by level', () => {
    for (const { level, expectedDice } of [
      { level: 6, expectedDice: '1d8+4' }, // rank 2 (no mult), bite 1d8
      { level: 7, expectedDice: '2d10+4' }, // rank 3 = double weapon damage, bite 1d8->1d10 (+1 inc), 2*1d10 = 2d10
      { level: 13, expectedDice: '6d6+12' }, // rank 5 = triple weapon damage, bite 1d8->2d6 (+2 inc), 3*2d6 = 6d6
      { level: 19, expectedDice: '12d8+24' }, // rank 7 = six times weapon damage, bite 1d8->2d8 (+3 inc), 6*2d8 = 12d8
    ]) {
      const monster = Creature.new();
      monster.setRequiredProperties({
        base_class: 'brute',
        elite: false,
        level,
        alignment: 'neutral',
        creature_origin: 'natural',
        creature_types: ['beast'],
        size: 'medium',
      });
      monster.setProperties({ name: 'Test Beast' });
      monster.addWeaponMult('bite');
      const strikeAbility = monster.getActiveAbilities()[0];
      expect(
        calculateStrikeDamage(monster, strikeAbility, false).toString(),
        `Level ${level} monster has expected damage`,
      ).toBe(expectedDice);
    }
  });
});

// These are effectively change detector integration tests, so don't add many here.
describe('convertAbilityToMonsterLatex', () => {
  let simpleCreature: Creature;

  beforeEach(() => {
    simpleCreature = Creature.new();
    simpleCreature.setProperties({
      name: 'Simple Creature',
      level: 10,
      strength_at_creation: 5, // Allows differentiating regular accuracy from brawling accuracy
    });
  });

  it('Weapon mult x2', () => {
    // Lazy way to define the ability, but it works
    simpleCreature.addWeaponMult('bite');
    const ability = simpleCreature.getActiveAbilities()[0];
    expect(convertAbilityToMonsterLatex(simpleCreature, ability)).toStrictEqual(
      `\\begin{activeability}*{Bite}{Standard action}
      \\abilitytags \\abilitytag{Versatile Stance}
      \\rankline
      \\hypertargetraised{maneuver:Bite}{}%
      \\hypertargetraised{maneuver:bite}{}%
      \\noindent
      The $name makes a +5 melee strike vs. Armor with its bite.%
        \\vspace{0.25em}
        \\hit 3d8+10 damage.% 
      \\vspace{0.1em}%
    \\end{activeability}`,
    );
  });

  it('Grapple', () => {
    // Lazy way to define the ability, but it works
    simpleCreature.addManeuver('Grapple');
    const ability = simpleCreature.getActiveAbilities()[0];
    expect(convertAbilityToMonsterLatex(simpleCreature, ability)).toBe(
      `\\begin{activeability}*{Grapple}{Standard action}
      \\abilitytags \\abilitytag{Brawling}, \\abilitytag{Physical}, \\abilitytag{Size-Based}
      \\rankline
      \\hypertargetraised{maneuver:Grapple}{}%
      \\hypertargetraised{maneuver:grapple}{}%
      \\noindent
      The $name makes a +7 attack with a free hand against the Brawn and Reflex defenses of one creature it \\glossterm{touches}.%
        \\vspace{0.25em}
        \\hit The $name and the target are \\grappled by each other.
        
        \\crit The $name also controls the grapple.% 
      \\vspace{0.1em}%
    \\end{activeability}`,
    );
  });

  it('Piledriver', () => {
    simpleCreature.addManeuver('Piledriver');
    const ability = simpleCreature.getActiveAbilities()[0];
    expect(convertAbilityToMonsterLatex(simpleCreature, ability)).toBe(
      `\\begin{activeability}*{Piledriver}{Standard action}
      \\abilitytags \\abilitytag{Brawling}, \\abilitytag{Physical}
      \\rankline
      \\hypertargetraised{maneuver:Piledriver}{}%
      \\hypertargetraised{maneuver:piledriver}{}%
      \\noindent
      The $name makes a +7 attack vs. Brawn using a \\glossterm{free hand} against a creature it is \\glossterm{grappling}.%
        \\vspace{0.25em}
        \\hit 3d6+1d8+10 damage.% 
      \\vspace{0.1em}%
    \\end{activeability}`,
    );
  });

  it('Steady Slam (Mundane)', () => {
    simpleCreature.addManeuver('Steady Slam', { weapon: 'bite' });
    const ability = simpleCreature.getActiveAbilities()[0];
    expect(convertAbilityToMonsterLatex(simpleCreature, ability)).toMatch(/\\hit 1d8\+16 damage\./);
  });

  it('Steady Slam (Magical Maneuver)', () => {
    simpleCreature.addManeuver('Steady Slam', { weapon: 'bite', isMagical: true });
    const ability = simpleCreature.getActiveAbilities()[0];
    expect(convertAbilityToMonsterLatex(simpleCreature, ability)).toMatch(/\\hit 1d8\+11 damage\./);
  });
});

describe('reformatAsMonsterAbility', () => {
  let simpleCreature: Creature;

  beforeEach(() => {
    simpleCreature = Creature.new();
    simpleCreature.setProperties({
      name: 'Simple Creature',
      level: 10,
    });
  });

  it('throws appropriate errors', () => {
    expect(() => {
      const ability = makeAbility({
        name: 'Test Ability',
        effect: 'Make a strike.',
      });
      reformatAsMonsterAbility(simpleCreature, ability);
    }).toThrow(
      new Error('Monster ability Simple Creature.Test Ability: Strike ability has no weapon'),
    );

    expect(() => {
      const ability = makeAbility({
        name: 'Test Ability',
        weapon: 'bite',
        effect: 'Make a strike.',
        attack: { hit: 'damage', targeting: 'target' },
      });
      reformatAsMonsterAbility(simpleCreature, ability);
    }).toThrow(
      new Error(
        'Monster ability Simple Creature.Test Ability: Strike ability already makes an explicit attack',
      ),
    );
  });
});

describe('restructureStrikeAbility', () => {
  let mockCreature: Creature;

  beforeEach(() => {
    mockCreature = createStubCreature(
      { name: 'Simple Creature' },
      {
        getRelevantPower: () => 10,
        getSizeBasedSweepingTag: () => 'Sweeping (1)',
        calculateRank: () => 3,
      },
    );
  });

  describe('custom circumstances', () => {
    it('with no accuracy modifier', () => {
      const ability = makeStrikeAbility({
        name: 'Test Ability',
        weapon: 'bite',
        effect: 'Make a strike.',
      });
      restructureStrikeAbility(mockCreature, ability);
      expect(ability.attack).toMatchObject({
        hit: '1d8+10 damage.',
        targeting: 'The $name makes a $accuracy melee strike vs. Armor with its bite.',
      });
      expect(ability.tags).toMatchObject(['Versatile Stance', 'Sweeping (1)']);
    });

    it('with an extra effect after the strike', () => {
      const ability = makeStrikeAbility({
        name: 'Test Ability',
        weapon: 'bite',
        effect:
          'Make a strike. Then, you are \\briefly \\empowered. At the end of your next turn, you are \\briefly \\braced.',
      });
      restructureStrikeAbility(mockCreature, ability);
      expect(ability.attack).toMatchObject({
        hit: '1d8+10 damage.',
        targeting:
          'The $name makes a $accuracy melee strike vs. Armor with its bite. Then, it is \\briefly \\buff{empowered} \\reminder{\\plus3 damage}. At the end of its next turn, it is \\briefly \\braced.',
      });
    });

    it('with an accuracy modifier and an extra effect after the strike', () => {
      const ability = makeStrikeAbility({
        name: 'Test Ability',
        weapon: 'talons',
        effect:
          'Make a strike with a +1 accuracy bonus. Then, you are \\briefly \\empowered. At the end of your next turn, you are \\briefly \\braced.',
      });
      restructureStrikeAbility(mockCreature, ability);
      expect(ability.attack).toMatchObject({
        hit: '2d4+5 damage.',
        targeting:
          'The $name makes a $accuracy+1 melee strike vs. Armor with its talons. Then, it is \\briefly \\buff{empowered} \\reminder{\\plus3 damage}. At the end of its next turn, it is \\briefly \\braced.',
      });
    });

    it('with a +accuracy bonus', () => {
      const ability = makeStrikeAbility({
        name: 'Test Ability',
        weapon: 'claws',
        effect: 'Make a strike with a +4 accuracy bonus.',
      });
      restructureStrikeAbility(mockCreature, ability);
      expect(ability.attack).toMatchObject({
        hit: '2d4+5 damage.',
        targeting: 'The $name makes a $accuracy+4 melee strike vs. Armor with its claws.',
      });
    });

    it('with extraneous text and double damage', () => {
      const ability = makeStrikeAbility({
        name: 'Test Ability',
        weapon: 'bite',
        effect:
          'Make a strike using a longsword with a +4 accuracy bonus that deals double damage.',
      });
      restructureStrikeAbility(mockCreature, ability);
      expect(ability.attack).toMatchObject({
        hit: '2d8+20 damage.',
        targeting: 'The $name makes a $accuracy+4 melee strike vs. Armor with its bite.',
      });
    });

    it('with a -accuracy penalty', () => {
      const ability = makeStrikeAbility({
        name: 'Test Ability',
        weapon: 'stinger',
        effect: 'Make a strike with a -2 accuracy penalty.',
      });
      restructureStrikeAbility(mockCreature, ability);
      expect(ability.attack).toMatchObject({
        hit: '1d6+10 damage.',
        targeting: 'The $name makes a $accuracy-2 melee strike vs. Armor with its stinger.',
      });
    });

    it('with a \\plus accuracy bonus', () => {
      const ability = makeStrikeAbility({
        name: 'Test Ability',
        weapon: 'bite',
        effect: 'Make a strike with a \\plus3 accuracy bonus.',
      });
      restructureStrikeAbility(mockCreature, ability);
      expect(ability.attack).toMatchObject({
        hit: '1d8+10 damage.',
        targeting: 'The $name makes a $accuracy+3 melee strike vs. Armor with its bite.',
      });
    });

    it('with a \\minus accuracy penalty', () => {
      const ability = makeStrikeAbility({
        name: 'Test Ability',
        weapon: 'bite',
        effect: 'Make a strike with a \\minus1 accuracy penalty.',
      });
      restructureStrikeAbility(mockCreature, ability);
      expect(ability.attack).toMatchObject({
        hit: '1d8+10 damage.',
        targeting: 'The $name makes a $accuracy-1 melee strike vs. Armor with its bite.',
      });
    });

    it('with conditional double damage', () => {
      const ability = makeStrikeAbility({
        name: 'Test Ability',
        weapon: 'bite',
        effect: `
          Make a strike using a longsword.
          If the target is \\prone, the strike deals double damage.
        `,
      });
      restructureStrikeAbility(mockCreature, ability);
      expect(ability.attack).toMatchObject({
        hit: '2d8+20 damage.',
        targeting:
          'The $name makes a $accuracy melee strike vs. Armor with its bite. If the target is \\prone, the strike deals double damage.',
      });
    });
  });

  describe('standard maneuvers', () => {
    it('Mighty Charge', () => {
      const maneuver = standardizeManeuver({
        ...getManeuverByName('Mighty Charge'),
        weapon: 'bite',
      }) as StrikeActiveAbility;
      restructureStrikeAbility(mockCreature, maneuver);

      expect(maneuver).toStrictEqual({
        attack: {
          crit: undefined,
          hit: '2d8+10 damage.',
          miss: undefined,
          injury: undefined,
          targeting:
            'The $name can move up to its \\glossterm{speed} without reducing its available movement. Then, it can make a $accuracy-2 melee strike vs. Armor with its bite.',
        },
        cost: "You can't move for the rest of your turn.",
        isMagical: false,
        kind: 'maneuver',
        name: 'Mighty Charge',
        rank: 3,
        roles: ['dive'],
        tags: ['Versatile Stance', 'Sweeping (1)'],
        weapon: 'bite',
      });
    });
  });
});

describe('reformatAttackConsequences', () => {
  const simpleCreature = createStubCreature(
    { name: 'Test Monster' },
    {
      getRelevantPower: () => 10,
      calculateRank: () => 3,
    },
  );

  it('replaces damage rank in hit, crit, and injury', () => {
    const ability = makeAbility({
      rank: 3,
      isMagical: false,
      attack: {
        targeting: '',
        hit: '\\damagerankthree.',
        crit: 'Also deals \\damagerankfour.',
        injury: 'And \\damagerankfive.',
      },
    });
    reformatAttackConsequences(simpleCreature, ability);
    expect(ability.attack?.hit).toBe('1d8+10 damage.');
    expect(ability.attack?.crit).toBe('Also deals 2d6+10 damage.');
    expect(ability.attack?.injury).toBe('And 6d6 damage.');
  });

  it('replaces non-power damage scaling', () => {
    const ability = makeAbility({
      rank: 3,
      isMagical: false,
      attack: {
        targeting: '',
        hit: '\\damagerankthreelow.',
      },
    });
    reformatAttackConsequences(simpleCreature, ability);
    expect(ability.attack?.hit).toBe('3d8 damage.');
  });

  it('replaces non-power damage scaling with excess rank', () => {
    const ability = makeAbility({
      rank: 1,
      isMagical: false,
      attack: {
        targeting: '',
        hit: '\\damagerankfivelow.',
      },
    });
    reformatAttackConsequences(simpleCreature, ability);
    // +6d6 from excess rank
    expect(ability.attack?.hit).toBe('13d6 damage.');
  });

  it('removes extraneous damage text', () => {
    const ability = makeAbility({
      rank: 3,
      isMagical: false,
      attack: {
        targeting: '',
        hit: 'Deals \\damagerankthree, and any extra damage is doubled.',
      },
    });
    reformatAttackConsequences(simpleCreature, ability);
    expect(ability.attack?.hit).toBe('Deals 1d8+10 damage.');
  });

  it('clears ability.scaling to undefined if it was "damage"', () => {
    const ability = makeAbility({
      scaling: 'damage',
      attack: {
        targeting: '',
        hit: 'Deals damage.',
      },
    });
    reformatAttackConsequences(simpleCreature, ability);
    expect(ability.scaling).toBe(undefined);
  });

  it('does not clear ability.scaling if it was not "damage"', () => {
    const ability = makeAbility({
      scaling: 'accuracy',
      attack: {
        targeting: '',
        hit: 'Deals damage.',
      },
    });
    reformatAttackConsequences(simpleCreature, ability);
    expect(ability.scaling).toBe('accuracy');
  });
});

describe('calculateDamage', () => {
  const rank3Creature = createStubCreature(
    {},
    {
      getRelevantPower: () => 10,
      calculateRank: () => 3,
    },
  );

  const rank6Creature = createStubCreature(
    {},
    {
      getRelevantPower: () => 10,
      calculateRank: () => 6,
    },
  );

  it('dr3 as a rank 3 creature', () => {
    const ability = makeAbility({ rank: 3, isMagical: false });
    expect(calculateDamage(rank3Creature, ability, 3, false).toString()).toBe('1d8+10');
  });

  it('dr3 as a rank 3 creature using a rank 1 ability', () => {
    const ability = makeAbility({ rank: 1, isMagical: false });
    // +6 from scaling
    expect(calculateDamage(rank3Creature, ability, 3, false).toString()).toBe('2d6+1d8+10');
  });

  it('dr3 as a rank 6 creature', () => {
    const ability = makeAbility({ rank: 3, isMagical: false });
    // +9 from scaling
    expect(calculateDamage(rank6Creature, ability, 3, false).toString()).toBe('3d6+1d8+10');
  });

  it('dr4 as a rank 6 creature', () => {
    const ability = makeAbility({ rank: 4, isMagical: false });
    // +6d6 from scaling
    expect(calculateDamage(rank6Creature, ability, 4, false).toString()).toBe('6d6+10');
  });
});

it('convertLatexToWebText', () => {
  expect(convertLatexToWebText('\\glossterm{stamina}')).toBe('stamina');
  expect(convertLatexToWebText('\\weapontag{Heavy}')).toBe('Heavy');
  expect(convertLatexToWebText('\\reminder{plus 2}')).toBe('(plus 2)');
  expect(convertLatexToWebText('\\buff{empowered}')).toBe('empowered');
  expect(convertLatexToWebText('\\plus2')).toBe('+2');
  expect(convertLatexToWebText('\\minus3')).toBe('-3');
  expect(convertLatexToWebText('\\sparkle')).toBe('✨');
  expect(convertLatexToWebText('Hello \\\\ world')).toBe('Hello\nworld');
  expect(convertLatexToWebText('Ends with percent%')).toBe('Ends with percent');
});

it('prepareActiveAbilitiesForPreview', () => {
  const creature = Creature.new();
  creature.setProperties({
    name: 'Goblin Skirmisher',
    level: 1,
  });
  creature.addWeapon('spear');

  const rawAbility = makeAbility({
    name: 'Spear Strike',
    kind: 'maneuver',
    isMagical: false,
    weapon: 'spear',
    effect: 'Make a strike.',
  });

  const prepared = prepareActiveAbilitiesForWebPreview(creature, [rawAbility]);
  expect(prepared.length).toBe(1);
  const ability = prepared[0];
  expect(ability.name).toBe('Spear Strike');
  expect(ability.attack).toBeTruthy();

  // Verify that placeholders and LaTeX tags are correctly formatted
  expect(ability.attack?.targeting).toBe(
    'The goblin skirmisher makes a +0 strike vs. Armor with its spear.',
  );
  expect(ability.attack?.hit).toBe('1d6 damage.');

  const rawAbilityWithBonus = makeAbility({
    name: 'Talon Strike',
    kind: 'maneuver',
    isMagical: false,
    weapon: 'talons',
    effect: 'Make a strike with a +1 accuracy bonus.',
  });
  const preparedWithBonus = prepareActiveAbilitiesForWebPreview(creature, [rawAbilityWithBonus]);
  // Base creature accuracy (0) + weapon accuracy (2) + strike bonus (1) = +3
  expect(preparedWithBonus[0].attack?.targeting).toBe(
    'The goblin skirmisher makes a +3 melee strike vs. Armor with its talons.',
  );
});
