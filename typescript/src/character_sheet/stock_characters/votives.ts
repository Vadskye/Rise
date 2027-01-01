import type { StockCharacters } from '../stock_characters';
import { applyStockPresetToCreature } from '@src/builds/components/apply_preset';

export function addVotives(stock: StockCharacters) {
  stock.addCharacter('Votive', (c) => applyStockPresetToCreature(c, 'votive', 1), {
    baseClass: 'votive',
  });
  for (let level = 1; level <= 21; level++) {
    stock.addCharacter(`Votive ${level}`, (c) => applyStockPresetToCreature(c, 'votive', level), {
      baseClass: 'votive',
      level,
    });
  }
}
