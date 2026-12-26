import { beforeEach, describe, expect, it } from 'vitest';
import {
  evaluatePowerComparison,
  evaluateCreaturePowerScaling,
  runPowerScalingAnalysis,
} from './determine_power_scaling';
import { StockCharacters } from '@src/character_sheet/stock_characters';
import { clearAllCharacterSheets } from '@src/character_sheet/current_character_sheet';

describe('evaluatePowerComparison', () => {
  it('should calculate diff and pctDiff correctly for rank 3 sorcerer', () => {
    // Rank 3: DR = 1d8 + 7 = 4.5 + 7 = 11.5, DRL = 3d8 = 13.5
    // diff = 11.5 - 13.5 = -2.0, pctDiff = (-2.0 / 13.5) * 100 = -14.81% (< +10% target min => Insufficient power scaling)
    const result = evaluatePowerComparison(7, 'Sorcerer 7', 'sorcerer', 3, 7);
    expect(result.level).toBe(7);
    expect(result.rank).toBe(3);
    expect(result.power).toBe(7);
    expect(result.avgDR).toBe(11.5);
    expect(result.avgDRL).toBe(13.5);
    expect(result.diff).toBe(-2);
    expect(result.pctDiff.toFixed(2)).toBe('-14.81');
    expect(result.isOutlier).toBe(true);
    expect(result.status).toBe('Insufficient power scaling');
  });
});

describe('evaluateCreaturePowerScaling', () => {
  beforeEach(() => {
    clearAllCharacterSheets();
  });

  it('should evaluate power scaling for a stock creature', () => {
    const stock = new StockCharacters();
    stock.addAllCharacters();
    const sorc = stock.getCharacter('Sorcerer 7');
    expect(sorc).toBeTruthy();
    if (sorc) {
      const result = evaluateCreaturePowerScaling(sorc);
      expect(result.rank).toBe(3);
      expect(result.level).toBe(7);
      expect(result.power > 0).toBeTruthy();
    }
  });
});

describe('runPowerScalingAnalysis', () => {
  beforeEach(() => {
    clearAllCharacterSheets();
  });

  it('should run power scaling analysis for sorcerer across levels', () => {
    const stock = new StockCharacters();
    stock.addAllCharacters();

    const comparisons = runPowerScalingAnalysis(stock, { className: 'sorcerer' });
    expect(comparisons.length).toBe(21);
    expect(comparisons[0].level).toBe(1);
    expect(comparisons[20].level).toBe(21);
  });

  it('should filter by level when specified', () => {
    const stock = new StockCharacters();
    stock.addAllCharacters();

    const comparisons = runPowerScalingAnalysis(stock, { className: 'sorcerer', level: 10 });
    expect(comparisons.length).toBe(1);
    expect(comparisons[0].level).toBe(10);
  });

  it('should throw error for unknown class', () => {
    const stock = new StockCharacters();
    stock.addAllCharacters();

    expect(() => {
      runPowerScalingAnalysis(stock, { className: 'nonexistent_class' });
    }).toThrow();
  });
});
