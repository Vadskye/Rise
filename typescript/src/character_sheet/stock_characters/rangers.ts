import type { StockCharacters } from '../stock_characters';
import { applyStockPresetToCreature } from '@src/builds/components/apply_preset';

export function addRangers(stock: StockCharacters) {
  stock.addCharacter('Ranger', (c) => applyStockPresetToCreature(c, 'ranger', 1), {
    baseClass: 'ranger',
  });
  for (let level = 1; level <= 21; level++) {
    stock.addCharacter(`Ranger ${level}`, (c) => applyStockPresetToCreature(c, 'ranger', level), {
      baseClass: 'ranger',
      level,
    });
  }
}
