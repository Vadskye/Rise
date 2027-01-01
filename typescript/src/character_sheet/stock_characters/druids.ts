import type { StockCharacters } from '../stock_characters';
import { applyStockPresetToCreature } from '@src/builds/components/apply_preset';

export function addDruids(stock: StockCharacters) {
  stock.addCharacter('Druid', (c) => applyStockPresetToCreature(c, 'druid', 1), {
    baseClass: 'druid',
  });
  for (let level = 1; level <= 21; level++) {
    stock.addCharacter(`Druid ${level}`, (c) => applyStockPresetToCreature(c, 'druid', level), {
      baseClass: 'druid',
      level,
    });
  }
}
