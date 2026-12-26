import { describe, expect, it } from 'vitest';
import {
  addDiceIncrement,
  addDiceIncrementString,
  addDiceIncrementToPool,
  DICE_INCREMENT_ORDER,
} from './weapons';
import { DicePool } from '../core_mechanics/dice_pool';

it('DICE_INCREMENT_ORDER', () => {
  expect(DICE_INCREMENT_ORDER.length).toBe(12);
  expect(DICE_INCREMENT_ORDER[0]).toBe('1d2');
  expect(DICE_INCREMENT_ORDER[11]).toBe('4d10');
});

describe('addDiceIncrement', () => {
  it('increments by +1 along the ladder', () => {
    expect(addDiceIncrement({ count: 1, size: 2 }, 1)).toEqual({ count: 1, size: 3 });
    expect(addDiceIncrement({ count: 1, size: 3 }, 1)).toEqual({ count: 1, size: 4 });
    expect(addDiceIncrement({ count: 1, size: 4 }, 1)).toEqual({ count: 1, size: 6 });
    expect(addDiceIncrement({ count: 1, size: 6 }, 1)).toEqual({ count: 1, size: 8 });
    expect(addDiceIncrement({ count: 1, size: 8 }, 1)).toEqual({ count: 1, size: 10 });
    expect(addDiceIncrement({ count: 1, size: 10 }, 1)).toEqual({ count: 2, size: 6 });
    expect(addDiceIncrement({ count: 2, size: 6 }, 1)).toEqual({ count: 2, size: 8 });
    expect(addDiceIncrement({ count: 2, size: 8 }, 1)).toEqual({ count: 2, size: 10 });
    expect(addDiceIncrement({ count: 2, size: 10 }, 1)).toEqual({ count: 4, size: 6 });
    expect(addDiceIncrement({ count: 4, size: 6 }, 1)).toEqual({ count: 4, size: 8 });
    expect(addDiceIncrement({ count: 4, size: 8 }, 1)).toEqual({ count: 4, size: 10 });
  });

  it('decrements by -1 along the ladder', () => {
    expect(addDiceIncrement({ count: 2, size: 6 }, -1)).toEqual({ count: 1, size: 10 });
    expect(addDiceIncrement({ count: 1, size: 10 }, -1)).toEqual({ count: 1, size: 8 });
    expect(addDiceIncrement({ count: 1, size: 8 }, -1)).toEqual({ count: 1, size: 6 });
    expect(addDiceIncrement({ count: 4, size: 10 }, -1)).toEqual({ count: 4, size: 8 });
  });

  it('multiple steps', () => {
    expect(addDiceIncrement({ count: 1, size: 8 }, 2)).toEqual({ count: 2, size: 6 });
    expect(addDiceIncrement({ count: 1, size: 8 }, 3)).toEqual({ count: 2, size: 8 });
    expect(addDiceIncrement({ count: 2, size: 8 }, -2)).toEqual({ count: 1, size: 10 });
    expect(addDiceIncrement({ count: 1, size: 6 }, 0)).toEqual({ count: 1, size: 6 });
  });

  it('clamping on boundaries', () => {
    // Upper bound clamp
    expect(addDiceIncrement({ count: 4, size: 10 }, 1)).toEqual({ count: 4, size: 10 });
    expect(addDiceIncrement({ count: 4, size: 8 }, 5)).toEqual({ count: 4, size: 10 });

    // Lower bound clamp
    expect(addDiceIncrement({ count: 1, size: 2 }, -1)).toEqual({ count: 1, size: 2 });
    expect(addDiceIncrement({ count: 1, size: 6 }, -10)).toEqual({ count: 1, size: 2 });
  });

  it('throws on unknown dice pool', () => {
    expect(() => addDiceIncrement({ count: 3, size: 6 }, 1)).toThrow(
      /Match not found in progression/,
    );
    expect(() => addDiceIncrement({ count: 1, size: 12 }, 1)).toThrow(
      /Match not found in progression/,
    );
  });
});

it('addDiceIncrementString', () => {
  expect(addDiceIncrementString('1d8', 1)).toBe('1d10');
  expect(addDiceIncrementString('1d8', 2)).toBe('2d6');
  expect(addDiceIncrementString('1d8', -1)).toBe('1d6');
  expect(addDiceIncrementString('1d8+2', 1)).toBe('1d10+2');
  expect(addDiceIncrementString('2d6', 0)).toBe('2d6');
  expect(addDiceIncrementString('invalid', 1)).toBe('invalid');
});

it('addDiceIncrementToPool', () => {
  const d8Pool = DicePool.d8().addModifier(3);
  const incremented = addDiceIncrementToPool(d8Pool, 1);
  expect(incremented.toString()).toBe('1d10+3');

  const twoSteps = addDiceIncrementToPool(d8Pool, 2);
  expect(twoSteps.toString()).toBe('2d6+3');
});
