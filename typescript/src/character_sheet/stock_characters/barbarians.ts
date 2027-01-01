import type { StockCharacters } from '../stock_characters';
import { applyStockPresetToCreature } from '@src/builds/components/apply_preset';

export function addBarbarians(stock: StockCharacters) {
  stock.addCharacter('Barbarian', (c) => applyStockPresetToCreature(c, 'barbarian', 1), {
    baseClass: 'barbarian',
  });
  for (let level = 1; level <= 21; level++) {
    stock.addCharacter(
      `Barbarian ${level}`,
      (c) => applyStockPresetToCreature(c, 'barbarian', level),
      { baseClass: 'barbarian', level },
    );
  }
}
