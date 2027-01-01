import type { StockCharacters } from '../stock_characters';
import { applyStockPresetToCreature } from '@src/builds/components/apply_preset';

export function addPaladins(stock: StockCharacters) {
  stock.addCharacter('Paladin', (c) => applyStockPresetToCreature(c, 'paladin', 1), {
    baseClass: 'paladin',
  });
  for (let level = 1; level <= 21; level++) {
    stock.addCharacter(`Paladin ${level}`, (c) => applyStockPresetToCreature(c, 'paladin', level), {
      baseClass: 'paladin',
      level,
    });
  }
}
