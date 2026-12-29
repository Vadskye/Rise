import { describe, expect, it } from 'vitest';
import { StockCharacters } from '@src/character_sheet/stock_characters';
import { clearAllCharacterSheets } from '@src/character_sheet/current_character_sheet';

import {
  loadAllMonsters,
  getMonster,
  createTeam,
  createScenario,
} from '@src/combat/combat_scenario';

clearAllCharacterSheets();
const stock = new StockCharacters();
stock.addAllCharacters();

// Pre-load monsters for combat smoke tests
loadAllMonsters();

const SMOKE_TEST_LEVELS = new Set([1, 5, 10, 15, 21]);

describe('StockCharacters', () => {
  const names = stock.getCharacterNames();
  const smokeNames = names.filter((name) => {
    const meta = stock.getCharacterMetadata(name);
    return meta?.level !== undefined && SMOKE_TEST_LEVELS.has(meta.level);
  });

  it('getCharacter returns a clone', () => {
    const char1 = stock.getCharacter('Fighter');
    const char2 = stock.getCharacter('Fighter');
    expect(char1 && char2, 'Characters should exist').toBeTruthy();
    expect(char1 !== char2, 'Should return different instances').toBeTruthy();
  });

  it('getMonster returns a clone', () => {
    const monster1 = getMonster('Giant Wasp');
    const monster2 = getMonster('Giant Wasp');
    expect(monster1 && monster2, 'Monsters should exist').toBeTruthy();
    expect(monster1 !== monster2, 'Should return different instances').toBeTruthy();
  });

  describe('load all characters', () => {
    it('loads every stock character with positive hit points', () => {
      expect(names.length > 0, 'Should have some stock characters').toBeTruthy();

      for (const name of names) {
        const char = stock.getCharacterReadOnly(name);
        expect(char, `Character ${name} should exist`).toBeTruthy();
        if (char) {
          expect(char.hit_points > 0, `${name} should have hit points`).toBeTruthy();
        }
      }
    });

    it('automated armor selection', () => {
      expect(
        stock.getCharacterReadOnly('Fighter')?.body_armor_name,
        'Fighter should have breastplate',
      ).toBe('breastplate');
      expect(
        stock.getCharacterReadOnly('Cleric')?.body_armor_name,
        'Cleric should have scale',
      ).toBe('scale');
      expect(
        stock.getCharacterReadOnly('Druid')?.body_armor_name,
        'Druid should have buff leather',
      ).toBe('buff leather');
      expect(
        stock.getCharacterReadOnly('Barbarian')?.body_armor_name,
        'Barbarian should have scale',
      ).toBe('scale');
      expect(
        stock.getCharacterReadOnly('Paladin')?.body_armor_name,
        'Paladin should have breastplate',
      ).toBe('breastplate');
    });
  });

  for (const name of smokeNames) {
    it(`combat smoke test: ${name}`, () => {
      const char = stock.getCharacter(name);

      expect(char, `${name} should exist`).toBeTruthy();
      if (char) {
        const trainingTarget = getMonster('Giant Wasp');

        const charTeam = createTeam(name, [char]);
        const opponentTeam = createTeam('Opponent Team', [trainingTarget]);

        const scenario = createScenario([charTeam, opponentTeam]);
        // Just 10 iterations for a smoke test
        const result = scenario.simulate(10, { seed: 1 });

        expect(result.averageTurns > 0, 'Simulation should complete some turns').toBeTruthy();
        expect(
          (result.winRates['Character Team'] ?? 0) >= 0,
          'Win rate should be a valid number',
        ).toBeTruthy();
      }
    });
  }
});
