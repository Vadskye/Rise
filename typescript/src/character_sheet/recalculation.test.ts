import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearAllCharacterSheets,
  createCharacterSheet,
} from '@src/character_sheet/current_character_sheet';

beforeEach(() => {
  clearAllCharacterSheets();
});

describe('recalculation on sheet:opened', () => {
  it('recalculates trained skills', () => {
    const sheet = createCharacterSheet('test_char');

    sheet.setProperties({
      repeating_trainedskills_0_trained_skill: 'awareness',
      awareness_is_trained: '0',
    });
    sheet.triggerRecalculation();

    expect(
      sheet.getPropertyValue('awareness_is_trained'),
      'Initial set should work via sheet:opened',
    ).toBe('1');

    sheet.setProperties({ awareness_is_trained: '0' });
    expect(sheet.getPropertyValue('awareness_is_trained'), 'Manual overwrite should work').toBe(
      '0',
    );

    sheet.triggerRecalculation();

    expect(
      sheet.getPropertyValue('awareness_is_trained'),
      'Recalculation should restore trained status',
    ).toBe('1');
  });

  it('recalculates attuned effects', () => {
    const sheet = createCharacterSheet('test_char_attuned');

    sheet.setProperties({
      repeating_attunedmodifiers_0_is_active: '1',
      active_attunement_count: 0,
    });
    sheet.triggerRecalculation();

    expect(
      sheet.getPropertyValue('active_attunement_count'),
      'Initial set should work via sheet:opened',
    ).toBe(1);

    sheet.setProperties({ active_attunement_count: 0 });
    expect(sheet.getPropertyValue('active_attunement_count'), 'Manual overwrite should work').toBe(
      0,
    );

    sheet.triggerRecalculation();

    expect(
      sheet.getPropertyValue('active_attunement_count'),
      'Recalculation should restore attunement count',
    ).toBe(1);
  });

  it('recalculates vital wounds', () => {
    const sheet = createCharacterSheet('test_char_vital');

    sheet.setProperties({
      repeating_vitalwounds_0_vital_wound_roll: 5,
      all_defenses_vital_wound_modifier: 0,
    });
    sheet.triggerRecalculation();

    expect(
      sheet.getPropertyValue('all_defenses_vital_wound_modifier'),
      'Initial set should work via sheet:opened',
    ).toBe(-1);

    sheet.setProperties({ all_defenses_vital_wound_modifier: 0 });
    expect(
      sheet.getPropertyValue('all_defenses_vital_wound_modifier'),
      'Manual overwrite should work',
    ).toBe(0);

    sheet.triggerRecalculation();

    expect(
      sheet.getPropertyValue('all_defenses_vital_wound_modifier'),
      'Recalculation should restore vital wound penalty',
    ).toBe(-1);
  });
});
