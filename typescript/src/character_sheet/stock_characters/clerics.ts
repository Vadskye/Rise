import type { StockCharacters } from '../stock_characters';
import { applyStockPresetToCreature } from '@src/builds/components/apply_preset';

export function addClerics(stock: StockCharacters) {
  stock.addCharacter('Cleric', (c) => applyStockPresetToCreature(c, 'cleric', 1), {
    baseClass: 'cleric',
  });
  for (let level = 1; level <= 21; level++) {
    stock.addCharacter(`Cleric ${level}`, (c) => applyStockPresetToCreature(c, 'cleric', level), {
      baseClass: 'cleric',
      level,
    });
  }
}
