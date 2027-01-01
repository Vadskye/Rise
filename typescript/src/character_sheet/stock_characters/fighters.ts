import type { StockCharacters } from '../stock_characters';
import { applyStockPresetToCreature } from '@src/builds/components/apply_preset';

export function addFighters(stock: StockCharacters) {
  stock.addCharacter('Fighter', (c) => applyStockPresetToCreature(c, 'fighter', 1), {
    baseClass: 'fighter',
  });
  for (let level = 1; level <= 21; level++) {
    stock.addCharacter(`Fighter ${level}`, (c) => applyStockPresetToCreature(c, 'fighter', level), {
      baseClass: 'fighter',
      level,
    });
  }
}
