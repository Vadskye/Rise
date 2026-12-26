import { beforeEach, describe, expect, it } from 'vitest';
import { StockCharacters } from '@src/character_sheet/stock_characters';
import { clearAllCharacterSheets } from '@src/character_sheet/current_character_sheet';
import { getSpellByName } from '.';
import { nonsphereSpells } from './nonsphere_spells';

describe('getSpellByName', () => {
  beforeEach(() => {
    clearAllCharacterSheets();
  });

  it('resolves spells when loading representative spellcaster characters', () => {
    const stock = new StockCharacters();
    stock.addAllCharacters();
    for (const name of ['Wizard 1', 'Cleric 1', 'Druid 1']) {
      expect(stock.getCharacterReadOnly(name), `Should load ${name}`).toBeTruthy();
    }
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
