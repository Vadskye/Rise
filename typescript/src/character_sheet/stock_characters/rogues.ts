import type { StockCharacters } from '../stock_characters';
import { applyStockPresetToCreature } from '@src/builds/components/apply_preset';

export function addRogues(stock: StockCharacters) {
  stock.addCharacter('Rogue', (c) => applyStockPresetToCreature(c, 'rogue', 1), {
    baseClass: 'rogue',
  });
  for (let level = 1; level <= 21; level++) {
    stock.addCharacter(`Rogue ${level}`, (c) => applyStockPresetToCreature(c, 'rogue', level), {
      baseClass: 'rogue',
      level,
    });
  }
}
