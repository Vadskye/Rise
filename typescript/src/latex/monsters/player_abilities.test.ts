import t, { type Test } from 'tap';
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

t.test('reformatAttackTargeting', (t) => {
  let simpleCreature: Creature;

  t.beforeEach(() => {
    simpleCreature = Creature.new();
    simpleCreature.setProperties({
      level: 10,
    });
  });

  function testTargeting(localT: Test, original: string, expected: string) {
    const mockSpell = makeAbility({
      attack: {
        hit: 'stuff',
        targeting: original,
      },
    });
    const reformatted = structuredClone(mockSpell);
    reformatAttackTargeting(simpleCreature, reformatted);
    localT.matchStrict(reformatted.attack, {
      hit: 'stuff',
      targeting: expected,
    });
  }

  t.test('Calculating accuracy', (t) => {
    t.test('With a numeric accuracy bonus', (t) => {
      testTargeting(
        t,
        `Make an attack vs. Mental with a +4 accuracy bonus against something.`,
        `The $name makes a $accuracy+4 attack vs. Mental against something.`,
      );
      t.end();
    });

    t.test('With a numeric accuracy penalty', (t) => {
      testTargeting(
        t,
        `Make an attack vs. Mental with a -8 accuracy penalty against something.`,
        `The $name makes a $accuracy-8 attack vs. Mental against something.`,
      );
      t.end();
    });

    t.test('With a \\plus accuracy bonus', (t) => {
      testTargeting(
        t,
        `Make an attack vs. Mental with a \\plus2 accuracy bonus against something.`,
        `The $name makes a $accuracy+2 attack vs. Mental against something.`,
      );
      t.end();
    });

    t.test('With a \\minus accuracy penalty', (t) => {
      testTargeting(
        t,
        `Make an attack vs. Mental with a \\minus3 accuracy bonus against something.`,
        `The $name makes a $accuracy-3 attack vs. Mental against something.`,
      );
      t.end();
    });

    t.test('With a \\glossterm{accuracy} bonus', (t) => {
      testTargeting(
        t,
        `
          Make an attack vs. Mental with a +4 \\glossterm{accuracy} bonus against something.
        `,
        `
          The $name makes a $accuracy+4 attack vs. Mental against something.
        `,
      );
      t.end();
    });

    t.test('With accuracy scaling', (t) => {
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
      t.matchStrict(reformatted.attack, {
        hit: 'stuff',
        // 10th level, so rank 4, vs rank 1 spell
        targeting: 'The $name makes a $accuracy+3 attack vs. Mental against something.',
      });
      t.end();
    });

    t.end();
  });

  t.end();
});

t.test('standardizeModifierSign', (t) => {
  t.equal(standardizeModifierSign('-'), '-');
  t.equal(standardizeModifierSign('\\minus'), '-');
  t.equal(standardizeModifierSign('+'), '+');
  t.equal(standardizeModifierSign('\\plus'), '+');
  t.throws(
    () => standardizeModifierSign('invalid'),
    new Error("Unable to parse LaTeX modifier sign 'invalid'"),
  );
  t.end();
});

t.test('calculateStrikeDamage', (t) => {
  const mockCreature = createStubCreature(
    {},
    {
      getRelevantPower: (isMagical: boolean) => (isMagical ? 4 : 10),
    },
  );

  t.test('with no damage multiplier', (t) => {
    const ability = makeAbility({
      weapon: 'bite',
      effect: 'Make a strike.',
    });
    t.equal(calculateStrikeDamage(mockCreature, ability, false).toString(), '1d8+10');
    t.end();
  });

  t.test('with double damage multiplier', (t) => {
    const ability = makeAbility({
      weapon: 'claws',
      effect: 'Make a strike that deals double damage.',
    });
    t.equal(calculateStrikeDamage(mockCreature, ability, false).toString(), '4d4+10');
    t.end();
  });

  t.test('with extra damage', (t) => {
    const ability = makeAbility({
      weapon: 'bite',
      effect: 'Make a strike that deals 7 \\glossterm{extra damage}.',
    });
    t.equal(calculateStrikeDamage(mockCreature, ability, false).toString(), '1d8+17');
    t.end();
  });

  t.test('with double weapon damage and extra damage', (t) => {
    const ability = makeAbility({
      weapon: 'bite',
      effect: 'Make a strike that deals double weapon damage and 13 extra damage.',
    });
    t.equal(calculateStrikeDamage(mockCreature, ability, false).toString(), '2d8+23');
    t.end();
  });

  t.test('with triple damage multiplier', (t) => {
    const ability = makeAbility({
      weapon: 'tentacle',
      effect: 'Make a \\glossterm{strike} that deals triple damage.',
    });
    // Lower because this is a magical strike and tentacle has 0.5 power multiplier
    t.equal(calculateStrikeDamage(mockCreature, ability, true).toString(), '3d6+6');
    t.end();
  });

  t.test('with quadruple damage multiplier', (t) => {
    const ability = makeAbility({
      weapon: 'bite',
      effect: 'Make a \\glossterm{strike} that deals quadruple damage.',
    });
    t.equal(calculateStrikeDamage(mockCreature, ability, false).toString(), '4d8+40');
    t.end();
  });

  t.test('with a 8x weapon damage multiplier', (t) => {
    const ability = makeAbility({
      weapon: 'claws',
      effect: 'Make a \\glossterm{strike} that deals eight times weapon damage.',
    });
    t.equal(calculateStrikeDamage(mockCreature, ability, false).toString(), '16d4+5');
    t.end();
  });

  t.test('with a 8x weapon damage multiplier and extra damage', (t) => {
    const ability = makeAbility({
      weapon: 'claws',
      effect: 'Make a \\glossterm{strike} that deals eight times weapon damage and 3 extra damage.',
    });
    t.equal(calculateStrikeDamage(mockCreature, ability, false).toString(), '16d4+8');
    t.end();
  });

  t.test('with a double damage multiplier and extra damage', (t) => {
    const ability = makeAbility({
      weapon: 'bite',
      effect: 'Make a \\glossterm{strike} that deals double damage and 7 extra damage.',
    });
    t.equal(calculateStrikeDamage(mockCreature, ability, false).toString(), '2d8+34');
    t.end();
  });

  // Note that ignoring extranous *conditional* text may cause problems, and this test may
  // need to be updated later.
  t.test('With extraneous text and a double weapon damage multiplier', (t) => {
    const ability = makeAbility({
      weapon: 'bite',
      effect:
        'Make a strike using exactly one turkey leg wrapped around a longsword that deals double weapon damage if it is Tuesday.',
    });
    t.equal(calculateStrikeDamage(mockCreature, ability, false).toString(), '2d8+10');
    t.end();
  });

  t.test('with negative power', (t) => {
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
    t.equal(calculateStrikeDamage(creatureWithNegativePower, ability, false).toString(), '1d8-5');
    t.end();
  });

  t.test('with extra damage equal to power', (t) => {
    const ability = makeAbility({
      weapon: 'bite',
      effect: 'Make a strike that deals extra damage equal to your power.',
    });
    t.equal(calculateStrikeDamage(mockCreature, ability, false).toString(), '1d8+20');
    t.end();
  });

  t.test('with damage scaling and excess rank', (t) => {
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
    t.equal(calculateStrikeDamage(rank4Creature, ability, false).toString(), '1d8+16');
    t.end();
  });

  t.test('with damage scaling and global damage multiplier', (t) => {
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
    t.equal(calculateStrikeDamage(rank3Creature, ability, false).toString(), '2d8+28');
    t.end();
  });

  t.test('with weapon dice increments for singular weapons', (t) => {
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
    t.equal(calculateStrikeDamage(creatureInc1, ability, false).toString(), '1d10+10');
    t.equal(calculateStrikeDamage(creatureInc2, ability, false).toString(), '2d6+10');
    t.equal(calculateStrikeDamage(creatureInc3, ability, false).toString(), '2d8+10');
    t.end();
  });

  t.test('with weapon dice increments for plural weapons', (t) => {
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
    t.equal(calculateStrikeDamage(creatureInc1, ability, false).toString(), '2d6+5');
    t.equal(calculateStrikeDamage(creatureInc2, ability, false).toString(), '2d8+5');
    t.equal(calculateStrikeDamage(creatureInc3, ability, false).toString(), '2d10+5');
    t.end();
  });

  t.test('monster Creature instance automatically scales weapon dice increment by level', (t) => {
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
      t.equal(
        calculateStrikeDamage(monster, strikeAbility, false).toString(),
        expectedDice,
        `Level ${level} monster has expected damage`,
      );
    }
    t.end();
  });

  t.end();
});

// These are effectively change detector integration tests, so don't add many here.
t.test('convertAbilityToMonsterLatex', (t) => {
  let simpleCreature: Creature;

  t.beforeEach(() => {
    simpleCreature = Creature.new();
    simpleCreature.setProperties({
      name: 'Simple Creature',
      level: 10,
      strength_at_creation: 5, // Allows differentiating regular accuracy from brawling accuracy
    });
  });

  t.test('Weapon mult x2', (t) => {
    // Lazy way to define the ability, but it works
    simpleCreature.addWeaponMult('bite');
    const ability = simpleCreature.getActiveAbilities()[0];
    t.matchOnlyStrict(
      convertAbilityToMonsterLatex(simpleCreature, ability),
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

    t.end();
  });

  t.test('Grapple', (t) => {
    // Lazy way to define the ability, but it works
    simpleCreature.addManeuver('Grapple');
    const ability = simpleCreature.getActiveAbilities()[0];
    t.equal(
      convertAbilityToMonsterLatex(simpleCreature, ability),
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

    t.end();
  });

  t.test('Piledriver', (t) => {
    simpleCreature.addManeuver('Piledriver');
    const ability = simpleCreature.getActiveAbilities()[0];
    t.equal(
      convertAbilityToMonsterLatex(simpleCreature, ability),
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

    t.end();
  });

  t.test('Steady Slam (Mundane)', (t) => {
    simpleCreature.addManeuver('Steady Slam', { weapon: 'bite' });
    const ability = simpleCreature.getActiveAbilities()[0];
    t.match(convertAbilityToMonsterLatex(simpleCreature, ability), /\\hit 1d8\+16 damage\./);
    t.end();
  });

  t.test('Steady Slam (Magical Maneuver)', (t) => {
    simpleCreature.addManeuver('Steady Slam', { weapon: 'bite', isMagical: true });
    const ability = simpleCreature.getActiveAbilities()[0];
    t.match(convertAbilityToMonsterLatex(simpleCreature, ability), /\\hit 1d8\+11 damage\./);
    t.end();
  });

  t.end();
});

t.test('reformatAsMonsterAbility', (t) => {
  let simpleCreature: Creature;

  t.beforeEach(() => {
    simpleCreature = Creature.new();
    simpleCreature.setProperties({
      name: 'Simple Creature',
      level: 10,
    });
  });

  t.test('throws appropriate errors', (t) => {
    t.throws(() => {
      const ability = makeAbility({
        name: 'Test Ability',
        effect: 'Make a strike.',
      });
      reformatAsMonsterAbility(simpleCreature, ability);
    }, new Error('Monster ability Simple Creature.Test Ability: Strike ability has no weapon'));

    t.throws(() => {
      const ability = makeAbility({
        name: 'Test Ability',
        weapon: 'bite',
        effect: 'Make a strike.',
        attack: { hit: 'damage', targeting: 'target' },
      });
      reformatAsMonsterAbility(simpleCreature, ability);
    }, new Error('Monster ability Simple Creature.Test Ability: Strike ability already makes an explicit attack'));

    t.end();
  });

  t.end();
});

t.test('restructureStrikeAbility', (t) => {
  let mockCreature: Creature;

  t.beforeEach(() => {
    mockCreature = createStubCreature(
      { name: 'Simple Creature' },
      {
        getRelevantPower: () => 10,
        getSizeBasedSweepingTag: () => 'Sweeping (1)',
        calculateRank: () => 3,
      },
    );
  });

  t.test('custom circumstances', (t) => {
    t.test('with no accuracy modifier', (t) => {
      const ability = makeStrikeAbility({
        name: 'Test Ability',
        weapon: 'bite',
        effect: 'Make a strike.',
      });
      restructureStrikeAbility(mockCreature, ability);
      t.matchStrict(ability.attack, {
        hit: '1d8+10 damage.',
        targeting: 'The $name makes a $accuracy melee strike vs. Armor with its bite.',
      });
      t.matchStrict(ability.tags, ['Versatile Stance', 'Sweeping (1)']);
      t.end();
    });

    t.test('with an extra effect after the strike', (t) => {
      const ability = makeStrikeAbility({
        name: 'Test Ability',
        weapon: 'bite',
        effect:
          'Make a strike. Then, you are \\briefly \\empowered. At the end of your next turn, you are \\briefly \\braced.',
      });
      restructureStrikeAbility(mockCreature, ability);
      t.matchStrict(ability.attack, {
        hit: '1d8+10 damage.',
        targeting:
          'The $name makes a $accuracy melee strike vs. Armor with its bite. Then, it is \\briefly \\buff{empowered} \\reminder{\\plus3 damage}. At the end of its next turn, it is \\briefly \\braced.',
      });
      t.end();
    });

    t.test('with an accuracy modifier and an extra effect after the strike', (t) => {
      const ability = makeStrikeAbility({
        name: 'Test Ability',
        weapon: 'talons',
        effect:
          'Make a strike with a +1 accuracy bonus. Then, you are \\briefly \\empowered. At the end of your next turn, you are \\briefly \\braced.',
      });
      restructureStrikeAbility(mockCreature, ability);
      t.matchStrict(ability.attack, {
        hit: '2d4+5 damage.',
        targeting:
          'The $name makes a $accuracy+1 melee strike vs. Armor with its talons. Then, it is \\briefly \\buff{empowered} \\reminder{\\plus3 damage}. At the end of its next turn, it is \\briefly \\braced.',
      });
      t.end();
    });

    t.test('with a +accuracy bonus', (t) => {
      const ability = makeStrikeAbility({
        name: 'Test Ability',
        weapon: 'claws',
        effect: 'Make a strike with a +4 accuracy bonus.',
      });
      restructureStrikeAbility(mockCreature, ability);
      t.matchStrict(ability.attack, {
        hit: '2d4+5 damage.',
        targeting: 'The $name makes a $accuracy+4 melee strike vs. Armor with its claws.',
      });
      t.end();
    });

    t.test('with extraneous text and double damage', (t) => {
      const ability = makeStrikeAbility({
        name: 'Test Ability',
        weapon: 'bite',
        effect:
          'Make a strike using a longsword with a +4 accuracy bonus that deals double damage.',
      });
      restructureStrikeAbility(mockCreature, ability);
      t.matchStrict(ability.attack, {
        hit: '2d8+20 damage.',
        targeting: 'The $name makes a $accuracy+4 melee strike vs. Armor with its bite.',
      });
      t.end();
    });

    t.test('with a -accuracy penalty', (t) => {
      const ability = makeStrikeAbility({
        name: 'Test Ability',
        weapon: 'stinger',
        effect: 'Make a strike with a -2 accuracy penalty.',
      });
      restructureStrikeAbility(mockCreature, ability);
      t.matchStrict(ability.attack, {
        hit: '1d6+10 damage.',
        targeting: 'The $name makes a $accuracy-2 melee strike vs. Armor with its stinger.',
      });
      t.end();
    });

    t.test('with a \\plus accuracy bonus', (t) => {
      const ability = makeStrikeAbility({
        name: 'Test Ability',
        weapon: 'bite',
        effect: 'Make a strike with a \\plus3 accuracy bonus.',
      });
      restructureStrikeAbility(mockCreature, ability);
      t.matchStrict(ability.attack, {
        hit: '1d8+10 damage.',
        targeting: 'The $name makes a $accuracy+3 melee strike vs. Armor with its bite.',
      });
      t.end();
    });

    t.test('with a \\minus accuracy penalty', (t) => {
      const ability = makeStrikeAbility({
        name: 'Test Ability',
        weapon: 'bite',
        effect: 'Make a strike with a \\minus1 accuracy penalty.',
      });
      restructureStrikeAbility(mockCreature, ability);
      t.matchStrict(ability.attack, {
        hit: '1d8+10 damage.',
        targeting: 'The $name makes a $accuracy-1 melee strike vs. Armor with its bite.',
      });
      t.end();
    });

    t.test('with conditional double damage', (t) => {
      const ability = makeStrikeAbility({
        name: 'Test Ability',
        weapon: 'bite',
        effect: `
          Make a strike using a longsword.
          If the target is \\prone, the strike deals double damage.
        `,
      });
      restructureStrikeAbility(mockCreature, ability);
      t.matchStrict(ability.attack, {
        hit: '2d8+20 damage.',
        targeting:
          'The $name makes a $accuracy melee strike vs. Armor with its bite. If the target is \\prone, the strike deals double damage.',
      });
      t.end();
    });

    t.end();
  });

  t.test('standard maneuvers', (t) => {
    t.test('Mighty Charge', (t) => {
      const maneuver = standardizeManeuver({
        ...getManeuverByName('Mighty Charge'),
        weapon: 'bite',
      }) as StrikeActiveAbility;
      restructureStrikeAbility(mockCreature, maneuver);

      t.matchOnlyStrict(maneuver, {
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

      t.end();
    });

    t.end();
  });

  t.end();
});

t.test('reformatAttackConsequences', (t) => {
  const simpleCreature = createStubCreature(
    { name: 'Test Monster' },
    {
      getRelevantPower: () => 10,
      calculateRank: () => 3,
    },
  );

  t.test('replaces damage rank in hit, crit, and injury', (t) => {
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
    t.equal(ability.attack?.hit, '1d8+10 damage.');
    t.equal(ability.attack?.crit, 'Also deals 2d6+10 damage.');
    t.equal(ability.attack?.injury, 'And 6d6 damage.');
    t.end();
  });

  t.test('replaces non-power damage scaling', (t) => {
    const ability = makeAbility({
      rank: 3,
      isMagical: false,
      attack: {
        targeting: '',
        hit: '\\damagerankthreelow.',
      },
    });
    reformatAttackConsequences(simpleCreature, ability);
    t.equal(ability.attack?.hit, '3d8 damage.');
    t.end();
  });

  t.test('replaces non-power damage scaling with excess rank', (t) => {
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
    t.equal(ability.attack?.hit, '13d6 damage.');
    t.end();
  });

  t.test('removes extraneous damage text', (t) => {
    const ability = makeAbility({
      rank: 3,
      isMagical: false,
      attack: {
        targeting: '',
        hit: 'Deals \\damagerankthree, and any extra damage is doubled.',
      },
    });
    reformatAttackConsequences(simpleCreature, ability);
    t.equal(ability.attack?.hit, 'Deals 1d8+10 damage.');
    t.end();
  });

  t.test('clears ability.scaling to undefined if it was "damage"', (t) => {
    const ability = makeAbility({
      scaling: 'damage',
      attack: {
        targeting: '',
        hit: 'Deals damage.',
      },
    });
    reformatAttackConsequences(simpleCreature, ability);
    t.equal(ability.scaling, undefined);
    t.end();
  });

  t.test('does not clear ability.scaling if it was not "damage"', (t) => {
    const ability = makeAbility({
      scaling: 'accuracy',
      attack: {
        targeting: '',
        hit: 'Deals damage.',
      },
    });
    reformatAttackConsequences(simpleCreature, ability);
    t.equal(ability.scaling, 'accuracy');
    t.end();
  });

  t.end();
});

t.test('calculateDamage', (t) => {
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

  t.test('dr3 as a rank 3 creature', (t) => {
    const ability = makeAbility({ rank: 3, isMagical: false });
    t.equal(calculateDamage(rank3Creature, ability, 3, false).toString(), '1d8+10');
    t.end();
  });

  t.test('dr3 as a rank 3 creature using a rank 1 ability', (t) => {
    const ability = makeAbility({ rank: 1, isMagical: false });
    // +6 from scaling
    t.equal(calculateDamage(rank3Creature, ability, 3, false).toString(), '2d6+1d8+10');
    t.end();
  });

  t.test('dr3 as a rank 6 creature', (t) => {
    const ability = makeAbility({ rank: 3, isMagical: false });
    // +9 from scaling
    t.equal(calculateDamage(rank6Creature, ability, 3, false).toString(), '3d6+1d8+10');
    t.end();
  });

  t.test('dr4 as a rank 6 creature', (t) => {
    const ability = makeAbility({ rank: 4, isMagical: false });
    // +6d6 from scaling
    t.equal(calculateDamage(rank6Creature, ability, 4, false).toString(), '6d6+10');
    t.end();
  });

  t.end();
});

t.test('convertLatexToWebText', (t) => {
  t.equal(convertLatexToWebText('\\glossterm{stamina}'), 'stamina');
  t.equal(convertLatexToWebText('\\weapontag{Heavy}'), 'Heavy');
  t.equal(convertLatexToWebText('\\reminder{plus 2}'), '(plus 2)');
  t.equal(convertLatexToWebText('\\buff{empowered}'), 'empowered');
  t.equal(convertLatexToWebText('\\plus2'), '+2');
  t.equal(convertLatexToWebText('\\minus3'), '-3');
  t.equal(convertLatexToWebText('\\sparkle'), '✨');
  t.equal(convertLatexToWebText('Hello \\\\ world'), 'Hello\nworld');
  t.equal(convertLatexToWebText('Ends with percent%'), 'Ends with percent');
  t.end();
});

t.test('prepareActiveAbilitiesForPreview', (t) => {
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
  t.equal(prepared.length, 1);
  const ability = prepared[0];
  t.equal(ability.name, 'Spear Strike');
  t.ok(ability.attack);

  // Verify that placeholders and LaTeX tags are correctly formatted
  t.equal(
    ability.attack?.targeting,
    'The goblin skirmisher makes a +0 strike vs. Armor with its spear.',
  );
  t.equal(ability.attack?.hit, '1d6 damage.');

  const rawAbilityWithBonus = makeAbility({
    name: 'Talon Strike',
    kind: 'maneuver',
    isMagical: false,
    weapon: 'talons',
    effect: 'Make a strike with a +1 accuracy bonus.',
  });
  const preparedWithBonus = prepareActiveAbilitiesForWebPreview(creature, [rawAbilityWithBonus]);
  // Base creature accuracy (0) + weapon accuracy (2) + strike bonus (1) = +3
  t.equal(
    preparedWithBonus[0].attack?.targeting,
    'The goblin skirmisher makes a +3 melee strike vs. Armor with its talons.',
  );
  t.end();
});
