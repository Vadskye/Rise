import { CharacterSheet } from './character_sheet';
import {
  clearAllCharacterSheets,
  createCharacterSheet,
  createCharacterSheetFromSnapshot,
} from '@src/character_sheet/current_character_sheet';
import { beforeEach, describe, expect, it } from 'vitest';

describe('CharacterSheet', () => {
  let characterSheet: CharacterSheet;

  beforeEach(() => {
    clearAllCharacterSheets();
    characterSheet = new CharacterSheet('Test Character');
  });

  it('constructor initializes characterName', () => {
    expect(characterSheet.characterName, 'characterName should be initialized').toBe(
      'Test Character',
    );
  });

  it('getRepeatingSection returns a RepeatingSection instance', () => {
    const section = characterSheet.getRepeatingSection('trainedskills');
    expect(section, 'should return a repeating section').toBeTruthy();
  });

  it('copyStateFrom copies properties, repeating rows, and latestRowId without firing signals', () => {
    const source = new CharacterSheet('Source');
    const rowId = source.generateRowId();
    source.setProperties({
      level: 5,
      base_class: 'Fighter',
      [`repeating_temporarymodifiers_${rowId}_name`]: 'Rage',
      [`repeating_temporarymodifiers_${rowId}_value`]: 2,
    });

    const target = new CharacterSheet('Target');
    let signalCount = 0;
    target.onChange(['level', 'base_class', 'repeating_temporarymodifiers:name'], () => {
      signalCount += 1;
    });

    target.copyStateFrom(source);

    expect(signalCount, 'copyStateFrom should not emit signals').toBe(0);
    expect(target.getLatestRowId(), 'latestRowId should be preserved').toBe(
      source.getLatestRowId(),
    );
    expect(target.getAllProperties(), 'all copied properties should match source').toEqual(
      source.getAllProperties(),
    );
    expect(target.generateRowId(), 'next generated rowId should continue from source').toBe('1');
  });

  it('createCharacterSheetFromSnapshot keeps listeners reactive for subsequent mutations', () => {
    const source = createCharacterSheet('SnapshotSource');
    source.setProperties({
      name: 'SnapshotSource',
      level: 5,
      base_class: 'Fighter',
      constitution: 14,
      hit_die_size: 10,
      is_monster: false,
    });
    source.triggerRecalculation();
    const initialHp = Number(source.getPropertyValue('hit_points'));

    const snapshot = createCharacterSheetFromSnapshot('SnapshotClone', source);
    expect(Number(snapshot.getPropertyValue('hit_points')), 'cloned HP should match source').toBe(
      initialHp,
    );

    snapshot.setProperties({ level: 10 });
    const updatedHp = Number(snapshot.getPropertyValue('hit_points'));
    expect(updatedHp, 'changing level on snapshot should recalculate HP').toBeGreaterThan(
      initialHp,
    );
    expect(
      Number(source.getPropertyValue('hit_points')),
      'source HP should remain unchanged after mutating snapshot',
    ).toBe(initialHp);
  });
});
