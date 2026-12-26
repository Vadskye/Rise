import { beforeEach, expect, it } from 'vitest';
import { getAttrs, setAttrs } from './roll20_shim';
import { resetDefaultCharacterSheet } from '@src/character_sheet/current_character_sheet';

beforeEach(() => {
  resetDefaultCharacterSheet();
});

it('midair debuff', () => {
  setAttrs({
    level: 10,
    dexterity_at_creation: 0,
    base_class: 'fighter', // +1 Armor Defense
    midair: true,
  });

  getAttrs(
    ['armor_defense', 'reflex', 'armor_defense_debuff_explanation', 'reflex_debuff_explanation'],
    (attrs) => {
      // 10 level -> +5 defense
      // Fighter -> +1 armor defense, +3 reflex
      // Midair -> -4 armor defense, -4 reflex
      expect(attrs.armor_defense, 'Armor defense should be 2').toBe(5 + 1 - 4);
      expect(attrs.reflex, 'Reflex defense should be 4').toBe(5 + 3 - 4);
      expect(
        attrs.armor_defense_debuff_explanation,
        'Armor defense explanation should mention midair',
      ).toBe('-4 (midair)');
      expect(
        attrs.reflex_debuff_explanation,
        'Reflex defense explanation should mention midair',
      ).toBe('-4 (midair)');
    },
  );
});

it('midair and grappled together', () => {
  setAttrs({
    level: 10,
    dexterity_at_creation: 0,
    base_class: 'fighter',
    midair: true,
    grappled: true,
  });

  getAttrs(
    ['armor_defense', 'reflex', 'armor_defense_debuff_explanation', 'reflex_debuff_explanation'],
    (attrs) => {
      // 10 level -> +5 defense
      // Fighter -> +1 armor defense, +3 reflex
      // Midair -> -4 armor defense, -4 reflex
      // Grappled -> -2 armor defense, -2 reflex
      // Total debuff -> -6
      expect(attrs.armor_defense, 'Armor defense should be 0').toBe(5 + 1 - 6);
      expect(attrs.reflex, 'Reflex defense should be 2').toBe(5 + 3 - 6);
      // Explanations are comma-separated in alphabetical order of the cause usually,
      // but the code uses namedModifierMap.generateExplanation which might have its own order.
      // In sheet_worker.ts:
      // minus2('grappled', ...)
      // minus4('midair', ...)
      // They are added in that order.
      expect(attrs.armor_defense_debuff_explanation, 'Should contain midair').toMatch(/midair/);
      expect(attrs.armor_defense_debuff_explanation, 'Should contain grappled').toMatch(/grappled/);
    },
  );
});
