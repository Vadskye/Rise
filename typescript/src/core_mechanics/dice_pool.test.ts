import { DicePool } from './dice_pool';
import { describe, expect, it } from 'vitest';

describe('DicePool.toString', () => {
  it('simple dice', () => {
    expect(DicePool.xdy(1, 6).toString()).toBe('1d6');
    expect(DicePool.xdy(2, 8).toString()).toBe('2d8');
    expect(DicePool.xdyPlus(1, 10, 5).toString()).toBe('1d10+5');
  });

  it('multiple dice sizes', () => {
    const pool = DicePool.xdy(1, 4).addDice([{ size: 6 }]);
    expect(pool.toString()).toBe('1d4+1d6');
  });

  it('flat modifiers', () => {
    expect(DicePool.xdy(1, 6).addModifier(2).toString()).toBe('1d6+2');
    expect(DicePool.xdy(1, 6).addModifier(-2).toString()).toBe('1d6-2');
    expect(new DicePool([], 5).toString()).toBe('5');
    expect(new DicePool([], -5).toString()).toBe('-5');
  });

  it('multiplier', () => {
    const pool = DicePool.xdy(1, 6).addModifier(2).multiply(2);
    expect(pool.toString()).toBe('2d6+4');

    const poolNeg = DicePool.xdy(1, 6).addModifier(-1).multiply(2);
    expect(poolNeg.toString()).toBe('2d6-2');
  });

  it('weak', () => {
    const pool = new DicePool([{ size: 6 }], 4, false, 1, true);
    // Dice are not halved in non-maximized string, but modifier is.
    // 4 * 0.5 = 2.
    expect(pool.toString()).toBe('1d6+2');
  });

  it('maximized', () => {
    expect(new DicePool([{ size: 6 }], 2, true).toString()).toBe('8');
    expect(new DicePool([{ size: 6 }], 2, true, 2).toString()).toBe('16');
  });

  it('maximized with weak', () => {
    const pool = new DicePool([{ size: 6 }], 2, true, 1, true);
    // 6 (dice) + 1 (half of 2) = 7
    expect(pool.toString()).toBe('7');
  });

  it('complex negative modifiers', () => {
    // -2 * 2 = -4
    const pool = new DicePool([{ size: 6 }], -2, false, 2);
    expect(pool.toString()).toBe('2d6-4');

    // Multiple dice types with negative modifier
    const pool2 = new DicePool([{ size: 4 }, { size: 6 }], -1, false, 1);
    expect(pool2.toString()).toBe('1d4+1d6-1');

    // Negative multiplier and negative modifier
    // -1 * -2 = 2
    const pool3 = new DicePool([{ size: 6 }], -2, false, -1);
    expect(pool3.toString()).toBe('-1d6+2');
  });

  it('zero cases', () => {
    expect(new DicePool([], 0).toString()).toBe('0');
    expect(new DicePool([{ size: 6 }], 0, false, 0).toString()).toBe('0');
  });
});
