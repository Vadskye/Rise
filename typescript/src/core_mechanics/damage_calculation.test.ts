import { describe, expect, it } from 'vitest';
import { ActiveAbility } from '@src/abilities/active_abilities';
import { Creature } from '@src/character_sheet/creature';
import { calculateDamage, getEffectiveExcessDamageRank } from './damage_calculation';

function createStubCreature(rank: number, power: number): Creature {
  return {
    calculateRank: () => rank,
    getRelevantPower: () => power,
  } as unknown as Creature;
}

function makeAbility(overrides: Partial<ActiveAbility>): ActiveAbility {
  return {
    name: 'Test Ability',
    kind: 'spell',
    isMagical: false,
    rank: 1,
    roles: [],
    ...overrides,
  };
}

describe('getEffectiveExcessDamageRank', () => {
  it('returns the same rank for spells and other non-maneuver abilities', () => {
    expect(getEffectiveExcessDamageRank({ kind: 'spell' }, 2)).toBe(2);
    expect(getEffectiveExcessDamageRank({ kind: 'cantrip' }, 3)).toBe(3);
  });

  it('returns one rank lower (clamped at 0) for maneuvers', () => {
    expect(getEffectiveExcessDamageRank({ kind: 'maneuver' }, 0)).toBe(0);
    expect(getEffectiveExcessDamageRank({ kind: 'maneuver' }, 1)).toBe(0);
    expect(getEffectiveExcessDamageRank({ kind: 'maneuver' }, 2)).toBe(1);
    expect(getEffectiveExcessDamageRank({ kind: 'maneuver' }, 3)).toBe(2);
    expect(getEffectiveExcessDamageRank({ kind: 'maneuver' }, 6)).toBe(5);
  });
});

describe('calculateDamage', () => {
  it('scales maneuver excess rank as one damage rank lower while keeping base dice and power scaling', () => {
    const rank4Creature = createStubCreature(4, 10);
    const groundStomp = makeAbility({
      name: 'Ground Stomp',
      kind: 'maneuver',
      rank: 1,
      attack: { hit: '\\damageranktwo.', targeting: 'Make an attack vs. Reflex.' },
    });

    // dr2 base: 1d10, power 10 / 2 = +5
    // 3 excess ranks * dr1 (+2/rank) = +6
    expect(calculateDamage(rank4Creature, groundStomp, 2, false).toString()).toBe('1d10+11');
  });

  it('keeps full excess rank scaling for spells', () => {
    const rank4Creature = createStubCreature(4, 10);
    const spell = makeAbility({
      name: 'Test Spell',
      kind: 'spell',
      isMagical: true,
      rank: 1,
      attack: { hit: '\\damageranktwo.', targeting: 'Make an attack vs. Reflex.' },
    });

    // dr2 base: 1d10, power 10 / 2 = +5, 3 excess ranks * dr2 (1d6/rank) = +3d6
    expect(calculateDamage(rank4Creature, spell, 2, false).toString()).toBe('3d6+1d10+5');
  });

  it('keeps full excess rank scaling for maneuver healing', () => {
    const rank5Creature = createStubCreature(5, 0);
    const healingManeuver = makeAbility({
      name: 'Second Wind',
      kind: 'maneuver',
      rank: 3,
      effect: 'You regain \\hprankthree.',
    });

    // dr3 base: 1d8, 2 excess ranks * dr3 (1d6/rank) = +2d6
    expect(calculateDamage(rank5Creature, healingManeuver, 3, false, 'healing').toString()).toBe(
      '2d6+1d8',
    );
  });

  it('applies one-rank-lower excess scaling to low-power maneuver damage', () => {
    const rank3Creature = createStubCreature(3, 0);
    const maneuver = makeAbility({
      name: 'Low Power Maneuver',
      kind: 'maneuver',
      rank: 1,
    });

    // drl(2) base: 1d6+1d8, 2 excess ranks * drl(1) (+3/rank) = +6
    expect(calculateDamage(rank3Creature, maneuver, 2, true).toString()).toBe('1d6+1d8+6');
  });
});
