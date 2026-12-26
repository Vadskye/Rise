import { CharacterSheet } from './character_sheet';
import { beforeEach, describe, expect, it } from 'vitest';

describe('CharacterSheet', () => {
  let characterSheet: CharacterSheet;

  beforeEach(() => {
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
});
