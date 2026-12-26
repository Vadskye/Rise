import { describe, expect, it } from 'vitest';
import {
  createSeededRng,
  rollD10,
  rollD10WithPredicate,
  rollDice,
  rollDicePool,
  type ExplosionPredicate,
  type SeededRng,
} from '@src/combat/dice';
import { DicePool } from '@src/core_mechanics/dice_pool';

function makeFixedRng(values: number[]): SeededRng {
  let index = 0;
  return {
    next: () => 0,
    rollDie(sides: number): number {
      const val = values[index] ?? 1;
      index += 1;
      if (val < 1 || val > sides) {
        throw new Error(`Fixed value ${val} out of range for d${sides}`);
      }
      return val;
    },
    getState: () => index,
  };
}

describe('createSeededRng', () => {
  it('produces identical sequences for the same seed', () => {
    const rngA = createSeededRng(123456);
    const rngB = createSeededRng(123456);

    const seqA = Array.from({ length: 20 }, () => rngA.rollDie(10));
    const seqB = Array.from({ length: 20 }, () => rngB.rollDie(10));

    expect(seqA).toEqual(seqB);
    expect(rngA.getState()).toBe(rngB.getState());
  });

  it('produces distinct sequences for different seeds and stays within bounds', () => {
    const rngA = createSeededRng(1);
    const rngB = createSeededRng(2);

    const seqA = Array.from({ length: 20 }, () => rngA.rollDie(10));
    const seqB = Array.from({ length: 20 }, () => rngB.rollDie(10));

    expect(seqA).not.toEqual(seqB);
    for (const v of [...seqA, ...seqB]) {
      expect(v).toBeGreaterThanOrEqual(1);
      expect(v).toBeLessThanOrEqual(10);
    }
  });
});

describe('rollD10WithPredicate', () => {
  it('explodes on 10 only by default and caps at 2 explosions (3 total rolls)', () => {
    expect(rollD10WithPredicate(makeFixedRng([9]))).toEqual({
      rolls: [9],
      total: 9,
      explosions: 0,
      explosionBonus: 0,
    });

    expect(rollD10WithPredicate(makeFixedRng([10, 4]))).toEqual({
      rolls: [10, 4],
      total: 14,
      explosions: 1,
      explosionBonus: 4,
    });

    expect(rollD10WithPredicate(makeFixedRng([10, 10, 10, 10]))).toEqual({
      rolls: [10, 10, 10],
      total: 30,
      explosions: 2,
      explosionBonus: 20,
    });
  });

  it('supports Primed first-die-only explosion', () => {
    const primed: ExplosionPredicate = {
      firstDie: () => true,
      bonusDie: (roll) => roll === 10,
      maxExplosions: 2,
    };

    expect(rollD10WithPredicate(makeFixedRng([3, 5]), primed)).toEqual({
      rolls: [3, 5],
      total: 8,
      explosions: 1,
      explosionBonus: 5,
    });

    expect(rollD10WithPredicate(makeFixedRng([3, 10, 4]), primed)).toEqual({
      rolls: [3, 10, 4],
      total: 17,
      explosions: 2,
      explosionBonus: 14,
    });
  });

  it('supports expanded weapon ranges (7+/8+) and Rogue 1/2 explosion', () => {
    const range8Plus: ExplosionPredicate = {
      firstDie: (roll) => roll >= 8,
      bonusDie: (roll) => roll >= 8,
    };
    expect(rollD10WithPredicate(makeFixedRng([8, 7]), range8Plus)).toEqual({
      rolls: [8, 7],
      total: 15,
      explosions: 1,
      explosionBonus: 7,
    });

    const rogueLow: ExplosionPredicate = {
      firstDie: (roll) => roll === 1 || roll === 2 || roll === 10,
      bonusDie: (roll) => roll === 10,
    };
    expect(rollD10WithPredicate(makeFixedRng([2, 6]), rogueLow)).toEqual({
      rolls: [2, 6],
      total: 8,
      explosions: 1,
      explosionBonus: 6,
    });
    expect(rollD10WithPredicate(makeFixedRng([1, 10, 3]), rogueLow)).toEqual({
      rolls: [1, 10, 3],
      total: 14,
      explosions: 2,
      explosionBonus: 13,
    });
  });

  it('supports Paladin Chaos bonus-die-only expanded explosion', () => {
    const chaos: ExplosionPredicate = {
      firstDie: (roll) => roll === 10,
      bonusDie: (roll) => roll >= 7,
    };
    expect(rollD10WithPredicate(makeFixedRng([7]), chaos)).toEqual({
      rolls: [7],
      total: 7,
      explosions: 0,
      explosionBonus: 0,
    });
    expect(rollD10WithPredicate(makeFixedRng([10, 7, 4]), chaos)).toEqual({
      rolls: [10, 7, 4],
      total: 21,
      explosions: 2,
      explosionBonus: 11,
    });
  });

  it('suppresses explosions when suppressed is true (sickened / Votive)', () => {
    const suppressed: ExplosionPredicate = {
      firstDie: () => true,
      bonusDie: () => true,
      suppressed: true,
    };
    expect(rollD10WithPredicate(makeFixedRng([10, 10]), suppressed)).toEqual({
      rolls: [10],
      total: 10,
      explosions: 0,
      explosionBonus: 0,
    });
  });

  it('keeps rollD10 wrapper working with explicit rng', () => {
    expect(rollD10(false, makeFixedRng([10, 5]))).toBe(10);
    expect(rollD10(true, makeFixedRng([10, 5]))).toBe(15);
  });
});

describe('rollDicePool', () => {
  it('rolls dice directly with multiplier, diceMultiplier, and maximized options', () => {
    const pool = DicePool.xdyPlus(1, 8, 2);
    const rolled = rollDicePool(pool, makeFixedRng([3, 7]), { diceMultiplier: 2 });
    expect(rolled).toEqual({
      rolls: [
        { size: 8, value: 3 },
        { size: 8, value: 7 },
      ],
      diceTotal: 10,
      flatModifier: 4,
      total: 14,
    });

    const maximized = rollDicePool(pool.multiply(2), makeFixedRng([1]), {
      maximized: true,
      diceMultiplier: 2,
    });
    expect(maximized).toEqual({
      rolls: [
        { size: 8, value: 8 },
        { size: 8, value: 8 },
        { size: 8, value: 8 },
        { size: 8, value: 8 },
      ],
      diceTotal: 32,
      flatModifier: 8,
      total: 40,
    });
  });

  it('halves only flatModifier (floored) when weak is true', () => {
    const weakPool = DicePool.xdyPlus(1, 6, 3).makeWeak();
    expect(rollDicePool(weakPool, makeFixedRng([5]))).toEqual({
      rolls: [{ size: 6, value: 5 }],
      diceTotal: 5,
      flatModifier: 1,
      total: 6,
    });

    const weakDoubled = weakPool.multiply(2);
    expect(rollDicePool(weakDoubled, makeFixedRng([4, 2]))).toEqual({
      rolls: [
        { size: 6, value: 4 },
        { size: 6, value: 2 },
      ],
      diceTotal: 6,
      flatModifier: 3,
      total: 9,
    });
  });

  it('throws on invalid negative or non-integer effective multiplier', () => {
    const pool = DicePool.xdy(1, 6);
    expect(() => rollDicePool(pool, makeFixedRng([]), { diceMultiplier: -1 })).toThrow();
    expect(() => rollDicePool(pool, makeFixedRng([]), { diceMultiplier: 1.5 })).toThrow();
  });
});

describe('rollDice', () => {
  it('parses compound expressions, negative modifiers, and flat values', () => {
    expect(rollDice('1d8+1d6+5', makeFixedRng([4, 3]))).toBe(12);
    expect(rollDice('2d6-1', makeFixedRng([5, 2]))).toBe(6);
    expect(rollDice('1d8 + 2d4 - 3', makeFixedRng([6, 2, 3]))).toBe(8);
    expect(rollDice('3', makeFixedRng([]))).toBe(3);
    expect(rollDice('-2', makeFixedRng([]))).toBe(-2);
    expect(rollDice('1d6+-2', makeFixedRng([5]))).toBe(3);
  });

  it('throws on malformed or empty expressions', () => {
    expect(() => rollDice('', makeFixedRng([]))).toThrow();
    expect(() => rollDice('1d8+foo', makeFixedRng([3]))).toThrow();
    expect(() => rollDice('1d0', makeFixedRng([]))).toThrow();
  });
});
