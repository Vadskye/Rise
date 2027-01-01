import type { StockCharacters } from '../stock_characters';
import { applyStockPresetToCreature } from '@src/builds/components/apply_preset';

export function addMonks(stock: StockCharacters) {
  stock.addCharacter('Monk', (c) => applyStockPresetToCreature(c, 'monk', 1), {
    baseClass: 'monk',
  });
  for (let level = 1; level <= 21; level++) {
    stock.addCharacter(`Monk ${level}`, (c) => applyStockPresetToCreature(c, 'monk', level), {
      baseClass: 'monk',
      level,
    });
  }
}
