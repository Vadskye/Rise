import { describe, expect, it, vi } from 'vitest';
import { computeAreaRank } from './area_rank';

describe('computeAreaRank', () => {
  it('computes cone area ranks and normalizes med to medium', () => {
    expect(computeAreaRank({ shape: 'cone', size: 'tiny' })).toBe(0);
    expect(computeAreaRank({ shape: 'cone', size: 'small' })).toBe(0);
    expect(computeAreaRank({ shape: 'cone', size: 'med' })).toBe(2);
    expect(computeAreaRank({ shape: 'cone', size: 'medium' })).toBe(2);
    expect(computeAreaRank({ shape: 'cone', size: 'large' })).toBe(4);
    expect(computeAreaRank({ shape: 'cone', size: 'huge' })).toBe(6);
    expect(computeAreaRank({ shape: 'cone', size: 'gargantuan' })).toBe(8);
    expect(computeAreaRank({ shape: 'cone', size: 'large', enemiesOnly: true })).toBe(5);
  });

  it('computes self vs ranged radius ranks and applies +2 for enemies-only self radius', () => {
    expect(computeAreaRank({ shape: 'radius', size: 'tiny', range: 'self' })).toBe(-1);
    expect(computeAreaRank({ shape: 'radius', size: 'small', range: 'self' })).toBe(0);
    expect(computeAreaRank({ shape: 'radius', size: 'med', range: 'self' })).toBe(2);
    expect(
      computeAreaRank({ shape: 'radius', size: 'med', range: 'self', enemiesOnly: true }),
    ).toBe(4);
    expect(computeAreaRank({ shape: 'radius', size: 'small', range: 'short' })).toBe(3);
    expect(
      computeAreaRank({ shape: 'radius', size: 'small', range: 'short', enemiesOnly: true }),
    ).toBe(4);
    expect(computeAreaRank({ shape: 'radius', size: 'medium', range: 'medium' })).toBe(7);
  });

  it('treats burst as radius', () => {
    expect(computeAreaRank({ shape: 'burst', size: 'med', range: 'self' })).toBe(
      computeAreaRank({ shape: 'radius', size: 'medium', range: 'self' }),
    );
    expect(
      computeAreaRank({ shape: 'burst', size: 'small', range: 'short', enemiesOnly: true }),
    ).toBe(computeAreaRank({ shape: 'radius', size: 'small', range: 'short', enemiesOnly: true }));
  });

  it('computes line, wall, multi, and chain area ranks', () => {
    expect(computeAreaRank({ shape: 'line', size: 'small' })).toBe(0);
    expect(computeAreaRank({ shape: 'line', size: 'med' })).toBe(1);
    expect(computeAreaRank({ shape: 'line', size: 'large' })).toBe(3);
    expect(computeAreaRank({ shape: 'line', size: 'huge' })).toBe(4);
    expect(computeAreaRank({ shape: 'line', size: 'gargantuan' })).toBe(5);

    expect(computeAreaRank({ shape: 'wall', size: 'small', range: 'short' })).toBe(0);
    expect(computeAreaRank({ shape: 'wall', size: 'large', range: 'medium' })).toBe(2);
    expect(computeAreaRank({ shape: 'wall', size: 'medium', range: 'long' })).toBe(3);

    expect(computeAreaRank({ shape: 'multi', range: 'short', maxTargets: 2 })).toBe(1);
    expect(computeAreaRank({ shape: 'multi', range: 'medium', maxTargets: 3 })).toBe(4);

    expect(computeAreaRank({ shape: 'chain', range: 'melee', maxTargets: 2 })).toBe(0);
    expect(computeAreaRank({ shape: 'chain', range: 'short', maxTargets: 3 })).toBe(2);
    expect(computeAreaRank({ shape: 'chain', range: 'medium', maxTargets: 4 })).toBe(5);
  });

  it('warns when chain maxTargets is less than 2', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      expect(computeAreaRank({ shape: 'chain', range: 'short', maxTargets: 1 })).toBe(1);
      expect(warnSpy).toHaveBeenCalledWith('Confusing chain max target count');
    } finally {
      warnSpy.mockRestore();
    }
  });
});
