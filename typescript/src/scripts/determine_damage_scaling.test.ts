import { beforeAll, describe, expect, it } from 'vitest';
import {
  evaluateComparison,
  evaluateCreatureDamageScaling,
  runDamageScalingAnalysis,
} from './determine_damage_scaling';
import { StockCharacters } from '@src/character_sheet/stock_characters';
import { clearAllCharacterSheets } from '@src/character_sheet/current_character_sheet';

let stock: StockCharacters;

beforeAll(() => {
  clearAllCharacterSheets();
  stock = new StockCharacters();
  stock.addAllCharacters();
});

describe('evaluateComparison', () => {
  it('should return null if X - Y <= 0', () => {
    const result = evaluateComparison(1, 'Test Sorcerer', 'sorcerer', 0, 1, 4);
    expect(result).toBe(null);
  });
});

describe('evaluateCreatureDamageScaling', () => {
  it('should evaluate all valid Y values for a creature', () => {
    const sorc = stock.getCharacterReadOnly('Sorcerer 7');
    expect(sorc).toBeTruthy();
    if (sorc) {
      const results = evaluateCreatureDamageScaling(sorc);
      // Rank 3 has Y=1 (R2), Y=2 (R1)
      expect(results.length).toBe(2);
      expect(results[0].rankY).toBe(2);
      expect(results[1].rankY).toBe(1);
    }
  });
});

describe('runDamageScalingAnalysis', () => {
  it('should support DRL low-power scaling analysis', () => {
    const comparisons = runDamageScalingAnalysis(stock, { className: 'sorcerer', drl: true });
    expect(comparisons.length > 0).toBeTruthy();
  });

  it('should sort comparisons by Alt Rank when sortByAltRank is true', () => {
    const comparisons = runDamageScalingAnalysis(stock, {
      className: 'sorcerer',
      sortByAltRank: true,
    });
    expect(comparisons.length > 0).toBeTruthy();

    for (let i = 1; i < comparisons.length; i++) {
      const prev = comparisons[i - 1];
      const curr = comparisons[i];
      if (prev.rankY === curr.rankY) {
        expect(
          prev.level <= curr.level,
          `Expected prev level (${prev.level}) <= curr level (${curr.level}) when rankY matches`,
        ).toBeTruthy();
      } else {
        expect(
          prev.rankY < curr.rankY,
          `Expected prev rankY (${prev.rankY}) < curr rankY (${curr.rankY})`,
        ).toBeTruthy();
      }
    }
  });

  it('should throw error for unknown class', () => {
    expect(() => {
      runDamageScalingAnalysis(stock, { className: 'nonexistent_class' });
    }).toThrow();
  });
});
