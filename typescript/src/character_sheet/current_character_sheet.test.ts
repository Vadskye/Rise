import { expect, it } from 'vitest';
import { CharacterSheet } from '@src/character_sheet/character_sheet';
import {
  getCurrentCharacterSheet,
  setCurrentCharacterSheet,
  clearAllCharacterSheets,
} from '@src/character_sheet/current_character_sheet';

it('can access one sheet while a different sheet is active', () => {
  setCurrentCharacterSheet('apple');
  const appleSheet: CharacterSheet = getCurrentCharacterSheet();
  appleSheet.setProperties({
    level: 1,
    name: 'apple',
  });

  setCurrentCharacterSheet('banana');
  const bananaSheet = getCurrentCharacterSheet();
  bananaSheet.setProperties({
    level: 2,
    name: 'banana',
  });

  appleSheet.getAttrs(['level', 'name'], (attrs) => {
    expect(attrs.level).toBe(1);
    expect(attrs.name).toBe('apple');
  });
});

it('triggers work for inactive sheets', () => {
  clearAllCharacterSheets();
  setCurrentCharacterSheet('apple');
  const appleSheet: CharacterSheet = getCurrentCharacterSheet();
  appleSheet.setProperties({
    level: 1,
    name: 'apple',
  });

  setCurrentCharacterSheet('banana');
  const bananaSheet = getCurrentCharacterSheet();
  bananaSheet.setProperties({
    level: 2,
    name: 'banana',
  });

  appleSheet.getAttrs(['hit_points', 'level', 'name'], (attrs) => {
    expect(attrs).toEqual({
      hit_points: 10,
      level: 1,
      name: 'apple',
    });
  });
});
