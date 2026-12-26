import { beforeEach, describe, expect, it } from 'vitest';
import { StockCharacters } from '@src/character_sheet/stock_characters';
import { clearAllCharacterSheets } from '@src/character_sheet/current_character_sheet';
import { getSpellByName } from '.';
import { nonsphereSpells } from './nonsphere_spells';

describe('getSpellByName', () => {
  beforeEach(() => {
    clearAllCharacterSheets();
  });

  it('should work when loading all characters', () => {
    const stock = new StockCharacters();
    expect(() => {
      stock.addAllCharacters();
    }, 'Should not throw when adding all characters').not.toThrow();
  });

  it('should find nonsphere spells', () => {
    expect(nonsphereSpells.spells.length > 0, 'Should have some nonsphere spells').toBeTruthy();
    for (const spell of nonsphereSpells.spells) {
      expect(() => {
        getSpellByName(spell.name);
      }, `Should find spell ${spell.name}`).not.toThrow();
    }
  });
});
