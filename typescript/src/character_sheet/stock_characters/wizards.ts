import type { StockCharacters } from '../stock_characters';
import { applyStockPresetToCreature } from '@src/builds/components/apply_preset';

export function addWizards(stock: StockCharacters) {
  stock.addCharacter('Wizard', (c) => applyStockPresetToCreature(c, 'wizard', 1), {
    baseClass: 'wizard',
  });
  for (let level = 1; level <= 21; level++) {
    stock.addCharacter(`Wizard ${level}`, (c) => applyStockPresetToCreature(c, 'wizard', level), {
      baseClass: 'wizard',
      level,
    });
  }
}
