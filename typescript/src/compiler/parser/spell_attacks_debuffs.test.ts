import { describe, expect, it } from 'vitest';

import { lowerActiveAbility } from '@src/compiler/lower/action_lower';
import { normalizeUnitText } from '@src/compiler/normalize';
import { parseActiveAbility } from '@src/compiler/parser/ability_parser';
import { DicePool } from '@src/core_mechanics/dice_pool';

function parseNormalized(raw: string, unitKey: string) {
  return parseActiveAbility(normalizeUnitText(raw), unitKey);
}

describe('SPELL_ATTACK_DEBUFF_PATTERNS', () => {
  it('parses and lowers composite dice (XdY+ZdW) with sum invariance', () => {
    const raw =
      'Make an attack vs. Armor and Reflex against a creature within Short range. Hit: 2d6+1d6 damage.';
    const parsed = parseNormalized(raw, 'spell:composite_test');
    expect(parsed.ok, parsed.ok ? '' : parsed.message).toBe(true);
    if (!parsed.ok) {
      return;
    }

    expect(parsed.ability.damageFormula?.dice).toEqual(DicePool.xdy(2, 6));
    expect(parsed.ability.damageFormula?.extraDice).toEqual(DicePool.xdy(1, 6));

    const lowered = lowerActiveAbility(parsed.ability, {
      corpus: 'spell',
      unitKey: 'spell:composite_test',
      name: 'Composite Test',
      rank: 2,
    });
    expect(lowered.status).toBe('complete');
    expect(lowered.output?.kind).toBe('attack');
    if (lowered.output?.kind === 'attack') {
      expect(lowered.output.damageDice?.dice).toEqual([{ size: 6 }, { size: 6 }, { size: 6 }]);
      expect(lowered.output.damageDice?.averageDamage()).toBeCloseTo(
        DicePool.xdy(2, 6).averageDamage() + DicePool.xdy(1, 6).averageDamage(),
      );
      expect(lowered.output.powerMultiplier).toBe(0);
    }
  });

  it('parses composite dice with + half power and lowers mixed die sizes sorted', () => {
    const raw =
      'Make an attack vs. Fortitude against something you touch. Hit: 1d8+1d6 damage + half power.';
    const parsed = parseNormalized(raw, 'spell:composite_mixed');
    expect(parsed.ok, parsed.ok ? '' : parsed.message).toBe(true);
    if (!parsed.ok) {
      return;
    }

    const lowered = lowerActiveAbility(parsed.ability, {
      corpus: 'spell',
      unitKey: 'spell:composite_mixed',
      name: 'Composite Mixed',
      rank: 2,
    });
    expect(lowered.status).toBe('complete');
    if (lowered.output?.kind === 'attack') {
      expect(lowered.output.damageDice?.dice).toEqual([{ size: 6 }, { size: 8 }]);
      expect(lowered.output.powerMultiplier).toBe(0.5);
    }
  });

  it('parses higher_of_mundane_or_magical for spell strikes and lowers useHigherPower', () => {
    const raw = [
      'Make an attack vs. Armor against something adjacent to you.',
      'You use the higher of your magical power and your mundane power to determine your damage with the strike (see power).',
    ].join(' ');
    const parsed = parseNormalized(raw, 'spell:chilling_slash');
    expect(parsed.ok, parsed.ok ? '' : parsed.message).toBe(true);
    if (!parsed.ok) {
      return;
    }

    expect(parsed.ability.powerBasis).toBe('higher_of_mundane_or_magical');
    const lowered = lowerActiveAbility(parsed.ability, {
      corpus: 'spell',
      unitKey: 'spell:chilling_slash',
      name: 'Chilling Slash',
      rank: 2,
    });
    expect(lowered.status).toBe('complete');
    if (lowered.output?.kind === 'attack') {
      expect(lowered.output.useHigherPower).toBe(true);
      expect(lowered.output.powerMultiplier).toBe(1);
    }
  });

  it('parses corrode DoT clauses and lowers them onto dot hooks', () => {
    const raw = [
      'Make an attack vs. Fortitude against something you touch.',
      'Hit: \\damagerankone.',
      'The target also \\briefly \\debuff{corrodes} for \\damagerankone.',
    ].join(' ');
    const parsed = parseNormalized(raw, 'spell:caustic_grasp');
    expect(parsed.ok, parsed.ok ? '' : parsed.message).toBe(true);
    if (!parsed.ok) {
      return;
    }

    const lowered = lowerActiveAbility(parsed.ability, {
      corpus: 'spell',
      unitKey: 'spell:caustic_grasp',
      name: 'Caustic Grasp',
      rank: 1,
    });
    expect(lowered.status).toBe('complete');
    if (lowered.output?.kind === 'attack') {
      expect(lowered.output.damageDice).toEqual(DicePool.xdy(1, 6));
      expect(lowered.output.powerMultiplier).toBe(0.5);
      expect(lowered.output.hooks).toContainEqual({
        trigger: 'onHit',
        kind: 'dot',
        effectId: 'corrode',
        dice: DicePool.xdy(1, 6),
        powerMultiplier: 0.5,
      });
    }
  });

  it('parses standalone XdY damage, once-per-turn cap, Guiding Winds debuff, choose-up-to, and water bonus', () => {
    const guiding = parseNormalized(
      [
        'Make an attack vs. Reflex against up to two creatures within Distant range.',
        'Hit: The target \\briefly takes a -2 penalty to defenses against \\atAir abilities and projectile \\glossterm{strikes}.',
      ].join(' '),
      'spell:guiding_winds',
    );
    expect(guiding.ok, guiding.ok ? '' : guiding.message).toBe(true);
    if (guiding.ok) {
      expect(guiding.ability.defenses).toEqual(['reflex']);
      expect(guiding.ability.targetRange).toBe('distant');
    }

    const boon = parseNormalized(
      'Choose up to five creatures from among yourself and your \\glossterm{allies} within Medium range. Each target is \\briefly \\shielded.',
      'spell:mass_shield_boon',
    );
    expect(boon.ok, boon.ok ? '' : boon.message).toBe(true);
    if (boon.ok) {
      expect(boon.ability.targetScope).toBe('self_and_allies');
    }

    const water = parseNormalized(
      [
        'Make an attack vs. Fortitude against a creature within Short range.',
        'You gain a +2 accuracy bonus with the attack if there is a Large or larger body of water within Short range.',
        'You can only attack a given target with this spell once per turn.',
        'Hit: 1d10 damage.',
      ].join(' '),
      'spell:water_test',
    );
    expect(water.ok, water.ok ? '' : water.message).toBe(true);
    if (water.ok) {
      expect(water.ability.damageFormula?.dice).toEqual(DicePool.xdy(1, 10));
      expect(water.ability.damageFormula?.powerFactor).toBeUndefined();
    }
  });

  it('parses direct-attack spells across Pyromancy, Electromancy, Cryomancy, and Aeromancy', () => {
    const cases: readonly [string, string, readonly string[], string][] = [
      [
        'spell:pyro_immolating',
        'Make an attack vs. Armor and Reflex against everything in a \\smallarea radius within \\shortrange. Hit: \\damagerankthree. Miss: Half damage.',
        ['armor_defense', 'reflex'],
        'short',
      ],
      [
        'spell:electro_lightning_bolt',
        'Make an attack vs. Reflex against everything in a \\largearealong, 5 ft. wide line from you. Hit: \\damagerankone. Miss: Half damage.',
        ['reflex'],
        'none',
      ],
      [
        'spell:cryo_icicle',
        'Make an attack vs. Armor and Fortitude against something within \\shortrange. Hit: \\damagerankthree.',
        ['armor_defense', 'fortitude'],
        'short',
      ],
      [
        'spell:aero_guiding_winds',
        'Make an attack vs. Reflex against up to two creatures within \\distrange. Hit: The target \\briefly takes a -2 penalty to defenses against \\atAir abilities and projectile \\glossterm{strikes}.',
        ['reflex'],
        'distant',
      ],
    ];

    for (const [key, raw, expectedDefs, expectedRange] of cases) {
      const parsed = parseNormalized(raw, key);
      expect(parsed.ok, `${key}: ${parsed.ok ? '' : parsed.message}`).toBe(true);
      if (!parsed.ok) {
        continue;
      }
      expect(parsed.ability.defenses).toEqual(expectedDefs);
      if (expectedRange !== 'none') {
        expect(parsed.ability.targetRange).toBe(expectedRange);
      }
    }
  });

  it('fails closed on malformed optional clauses', () => {
    const badAcc = parseNormalized(
      'Make an attack vs. Reflex with a +2 accuracy against up to two creatures within Short range.',
      'spell:bad_acc',
    );
    expect(badAcc.ok).toBe(false);

    const badComposite = parseNormalized(
      'Make an attack vs. Reflex against a creature within Short range. Hit: 2d6+ damage.',
      'spell:bad_composite',
    );
    expect(badComposite.ok).toBe(false);
  });
});
