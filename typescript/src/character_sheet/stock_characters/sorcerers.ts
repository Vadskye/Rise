import type { StockCharacters } from '../stock_characters';
import { applyStockPresetToCreature } from '@src/builds/components/apply_preset';

export function addSorcerers(stock: StockCharacters) {
  stock.addCharacter('Sorcerer', (c) => applyStockPresetToCreature(c, 'sorcerer', 1), {
    baseClass: 'sorcerer',
  });
  for (let level = 1; level <= 21; level++) {
    stock.addCharacter(
      `Sorcerer ${level}`,
      (c) => applyStockPresetToCreature(c, 'sorcerer', level),
      {
        baseClass: 'sorcerer',
        level,
      },
    );
  }
}
